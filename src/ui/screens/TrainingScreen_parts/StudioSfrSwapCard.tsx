/** StudioSfrSwapCard.tsx — SFR-замены и профиль сопротивления (L-V7).
 *
 * Оформляет существующие SFR-замены движка как рекомендации с Δ SFR и
 * объяснением «почему»: профиль сопротивления (lengthened / mid / peak),
 * стабильность, распорка/пояс, SFR-тир, Δ к текущему упражнению под выбранную
 * цель (sfrForGoal), кнопка «Заменить» и deep-link в лабораторию упражнений.
 *
 * Только представление поверх экспортированных функций движка
 * (getSFRProfile / sfrForGoal / findBetterExerciseSwaps не пересчитываются):
 * движок объёма не меняется. Направление «Тренировочный журнал мастера»:
 * примитивы StudioKit, scoped-классы `.tstudio-sfr-*`, токены темы, 44px-цели,
 * без нативных select/checkbox и без градиентов/размытия.
 */
import React from 'react';
import { getExerciseById } from '../../../core/exercise-catalog';
import {
  getSFRProfile,
  sfrForGoal,
  type ExerciseSwapRec,
  type ProExerciseRow,
  type SFRProfile,
} from '../../../engines/volume-optimizer-pro.engine';
import type { TrainingLevel } from '../../../engines/volume-landmarks.engine';
import { EmptyState, LedgerTable, Note, StatusTag, type LedgerColumn } from './StudioKit';
import { dispatchTrainingOpenTab } from './training-open-tab';
import './StudioSfrSwapCard.css';

export type SfrSwapGoal = 'strength' | 'hypertrophy';

const DASH = '—';

/** Подпись позиции максимального натяжения (движок: lengthened / mid / shortened). */
export function lengthBiasLabel(value: string | null | undefined): string {
  if (value === 'lengthened') return 'растянутая позиция (lengthened)';
  if (value === 'shortened' || value === 'short' || value === 'peak') return 'пиковое сокращение (peak)';
  if (value === 'mid') return 'средняя (mid)';
  return 'профиль не указан';
}

/** Подпись стабильности упражнения (движок: supported / free / unstable). */
export function stabilityLabel(value: string | null | undefined): string {
  if (value === 'supported') return 'с опорой';
  if (value === 'free') return 'свободный вес';
  if (value === 'unstable') return 'нестабильно';
  return 'стабильность не указана';
}

function finiteOrNull(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** SFR-число для показа: 2 знака; NaN/undefined → прочерк (никогда «NaN»). */
export function formatSfr(value: number | null | undefined): string {
  const n = finiteOrNull(value);
  return n == null ? DASH : n.toFixed(2);
}

/** Δ SFR для показа: «+1.71 SFR», «-0.20 SFR», «0.00 SFR», при отсутствии данных — «—». */
export function formatSfrDelta(delta: number | null | undefined): string {
  const n = finiteOrNull(delta);
  if (n == null) return DASH;
  const rounded = Math.round(n * 100) / 100;
  if (rounded === 0) return '0.00 SFR';
  return `${rounded > 0 ? '+' : '-'}${Math.abs(rounded).toFixed(2)} SFR`;
}

/** Профиль упражнения под цель (сила поднимает базовые лифты, масса — опору). */
export function profileForGoal(exerciseId: string, goal?: SfrSwapGoal): SFRProfile | null {
  if (goal) return sfrForGoal(exerciseId, goal) ?? getSFRProfile(exerciseId);
  return getSFRProfile(exerciseId);
}

/** Δ SFR опции к текущему упражнению под цель; null, если у одного из них нет SFR-данных. */
export function sfrDeltaForOption(
  currentExerciseId: string,
  option: { exerciseId: string; sfr?: number },
  goal: SfrSwapGoal,
  currentFallback?: number,
): number | null {
  const currentProfile = profileForGoal(currentExerciseId, goal);
  const optionProfile = profileForGoal(option.exerciseId, goal);
  const currentRatio = finiteOrNull(currentProfile ? currentProfile.sfrRatio : currentFallback);
  const optionRatio = finiteOrNull(optionProfile ? optionProfile.sfrRatio : option.sfr);
  if (currentRatio == null || optionRatio == null) return null;
  return Math.round((optionRatio - currentRatio) * 100) / 100;
}

function tierTone(tier: SFRProfile['tier']): 'ok' | 'signal' | 'warn' | 'danger' {
  if (tier === 'S') return 'ok';
  if (tier === 'A') return 'signal';
  if (tier === 'B') return 'warn';
  return 'danger';
}

export interface SfrReferenceRow {
  exerciseId: string;
  name: string;
  profile: SFRProfile;
  tier: SFRProfile['tier'];
  sfr: number;
  bestFor: string;
  lengthBias: string;
  stability: string;
}

/** Строки справочника «SFR-экономика»: уникальные упражнения программы (до limit) с профилем. */
export function buildSfrReferenceRows(rows: ProExerciseRow[] | undefined, limit = 10): SfrReferenceRow[] {
  if (!rows || rows.length === 0) return [];
  const seen = new Set<string>();
  const out: SfrReferenceRow[] = [];
  for (const row of rows) {
    if (out.length >= limit) break;
    if (seen.has(row.exerciseId)) continue;
    const profile = getSFRProfile(row.exerciseId);
    const ex = getExerciseById(row.exerciseId);
    if (!profile || !ex) continue;
    seen.add(row.exerciseId);
    out.push({
      exerciseId: row.exerciseId,
      name: ex.name,
      profile,
      tier: profile.tier,
      sfr: profile.sfrRatio,
      bestFor: profile.bestFor,
      lengthBias: lengthBiasLabel(profile.lengthBias),
      stability: stabilityLabel(profile.stability),
    });
  }
  return out;
}

const REFERENCE_COLUMNS: LedgerColumn<SfrReferenceRow>[] = [
  {
    key: 'exercise',
    label: 'Упражнение',
    render: (row) => <span className="tstudio-sfr-ref-name">{row.name}</span>,
  },
  {
    key: 'tier',
    label: 'Тир',
    render: (row) => (
      <span className="tstudio-sfr-ref-tier" data-tier={row.tier}>
        {row.tier}
      </span>
    ),
  },
  {
    key: 'sfr',
    label: 'SFR',
    align: 'right',
    render: (row) => <span className="tstudio-sfr-ref-sfr">{formatSfr(row.sfr)}</span>,
  },
  {
    key: 'bestFor',
    label: 'Лучше всего для',
    render: (row) => row.bestFor,
  },
  {
    key: 'profile',
    label: 'Профиль',
    render: (row) => row.lengthBias,
  },
  {
    key: 'stability',
    label: 'Стабильность',
    render: (row) => row.stability,
  },
];

const GOAL_DEFS: ReadonlyArray<{ id: SfrSwapGoal; label: string; ariaLabel: string }> = [
  { id: 'hypertrophy', label: '💪 Масса', ariaLabel: 'SFR-цель: масса' },
  { id: 'strength', label: '🏋️ Сила', ariaLabel: 'SFR-цель: сила' },
];

export interface SfrSwapCardProps {
  /** Рекомендации движка findBetterExerciseSwaps (уже отфильтрованы по инвентарю/уровню). */
  swaps: ExerciseSwapRec[];
  /** Текущая цель ранжира SFR (преддефолт: pl → сила, иначе масса). */
  goal: SfrSwapGoal;
  onGoalChange: (goal: SfrSwapGoal) => void;
  /** Применить замену: fromExerciseId → toExerciseId. */
  onSwap: (fromExerciseId: string, toExerciseId: string) => void;
  /** Инвентарь профиля (движок уже отсеял чужие упражнения). */
  equipment?: string[];
  /** Уровень: новичкам движок не предлагает технически сложные паттерны. */
  level?: TrainingLevel;
  /** Строки программы — для справочника «SFR-экономика (справка)». */
  rows?: ProExerciseRow[];
  /** Переопределить переход в лабораторию (по умолчанию — training-open-tab 'exercise_lab'). */
  onOpenLab?: () => void;
}

export const SfrSwapCard: React.FC<SfrSwapCardProps> = ({
  swaps,
  goal,
  onGoalChange,
  onSwap,
  equipment,
  level,
  rows,
  onOpenLab,
}) => {
  const referenceRows = buildSfrReferenceRows(rows);
  const openLab = onOpenLab ?? (() => dispatchTrainingOpenTab('exercise_lab'));
  const inventory =
    equipment && equipment.length > 0
      ? `🏋️ Инвентарь: ${equipment.join(', ')} · чужие упражнения отсечены из замен`
      : '🏋️ Инвентарь в профиле не задан — замены без фильтра по оборудованию';
  const levelNote = level === 'beginner' ? ' · новичкам движок не предлагает сложные паттерны' : '';

  return (
    <div className="tstudio-sfr">
      <div className="tstudio-sfr-goals" role="group" aria-label="Цель SFR-замен">
        {GOAL_DEFS.map((g) => (
          <button
            key={g.id}
            type="button"
            className="tstudio-sfr-goal-btn"
            aria-label={g.ariaLabel}
            aria-pressed={goal === g.id}
            onClick={() => onGoalChange(g.id)}
          >
            {g.label}
          </button>
        ))}
      </div>
      <p className="tstudio-sfr-hint">
        Ранжир по SFR под цель: «Сила» поднимает SFR базовых лифтов (×1.15, тир выше), «Масса» даёт +5% упражнениям с
        опорой. SFR, профиль сопротивления и Δ — ориентир, не индивидуальный прогноз.
      </p>
      <p className="tstudio-sfr-inventory">
        {inventory}
        {levelNote}
      </p>

      {swaps.length === 0 ? (
        <EmptyState
          title="Замен не найдено"
          hint="SFR-профиль упражнений не лучше текущего или нет данных SFR-DB — попробуйте другую цель."
        />
      ) : (
        <div className="tstudio-sfr-recs">
          {swaps.map((s) => {
            const currentName = s.currentName || 'Упражнение';
            const currentProfile = profileForGoal(s.currentExerciseId, goal);
            const currentRatio = currentProfile ? currentProfile.sfrRatio : s.currentSFR;
            const currentBracing = finiteOrNull(currentProfile?.bracingCost);
            const currentGoalNote = currentProfile?.goalNote;
            const currentBestFor = currentProfile?.bestFor;
            return (
              <article key={s.currentExerciseId} className="tstudio-sfr-rec" aria-label={`SFR-замена: ${currentName}`}>
                <header className="tstudio-sfr-rec-head">
                  <div className="tstudio-sfr-rec-title">
                    <span className="tstudio-sfr-kicker">Текущее</span>
                    <h4 className="tstudio-sfr-name">{currentName}</h4>
                  </div>
                  <div className="tstudio-sfr-tags">
                    {currentProfile ? (
                      <span className="tstudio-sfr-tier" data-tier={currentProfile.tier}>
                        <StatusTag tone={tierTone(currentProfile.tier)}>Тир {currentProfile.tier}</StatusTag>
                      </span>
                    ) : null}
                    <span className="tstudio-sfr-badge">SFR {formatSfr(currentRatio)}</span>
                  </div>
                  <button
                    type="button"
                    className="tstudio-sfr-link"
                    aria-label="Открыть упражнение в лаборатории"
                    onClick={openLab}
                  >
                    Открыть в лаборатории
                  </button>
                </header>

                <p className="tstudio-sfr-meta">
                  <span data-field="length-bias">
                    Профиль сопротивления: {lengthBiasLabel(currentProfile?.lengthBias)}
                  </span>
                  <span data-field="stability">Стабильность: {stabilityLabel(currentProfile?.stability)}</span>
                  {currentBracing != null ? (
                    <span data-field="bracing">Распорка/пояс: {currentBracing}/100</span>
                  ) : null}
                  {currentBestFor ? <span data-field="best-for">Лучше всего для: {currentBestFor}</span> : null}
                  {currentGoalNote ? <span data-field="goal-note">{currentGoalNote}</span> : null}
                </p>

                <div className="tstudio-sfr-options" role="list" aria-label={`Варианты замены для ${currentName}`}>
                  {s.betterOptions.map((opt, i) => {
                    const optionName = opt.name || 'Упражнение';
                    const optionProfile = profileForGoal(opt.exerciseId, goal);
                    const optionRatio = optionProfile ? optionProfile.sfrRatio : opt.sfr;
                    const delta = sfrDeltaForOption(s.currentExerciseId, opt, goal, currentRatio);
                    const deltaDir = delta == null ? 'na' : delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';
                    return (
                      <div key={opt.exerciseId} className="tstudio-sfr-option" role="listitem">
                        <div className="tstudio-sfr-option-head">
                          <span className="tstudio-sfr-option-num" aria-hidden="true">
                            {i + 1}
                          </span>
                          <h5 className="tstudio-sfr-option-name">{optionName}</h5>
                          <span className="tstudio-sfr-badge">SFR {formatSfr(optionRatio)}</span>
                          <span className="tstudio-sfr-badge tstudio-sfr-delta" data-delta={deltaDir}>
                            Δ {formatSfrDelta(delta)}
                          </span>
                        </div>
                        <p className="tstudio-sfr-meta">
                          <span data-field="length-bias">Профиль: {lengthBiasLabel(optionProfile?.lengthBias)}</span>
                          <span data-field="stability">Стабильность: {stabilityLabel(optionProfile?.stability)}</span>
                          {optionProfile?.bestFor ? (
                            <span data-field="best-for">Лучше всего для: {optionProfile.bestFor}</span>
                          ) : null}
                        </p>
                        {opt.reason ? <p className="tstudio-sfr-reason">{opt.reason}</p> : null}
                        <div className="tstudio-sfr-actions">
                          <button
                            type="button"
                            className="tstudio-sfr-btn"
                            aria-label={`Заменить на ${optionName}`}
                            onClick={() => onSwap(s.currentExerciseId, opt.exerciseId)}
                          >
                            Заменить
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <section className="tstudio-sfr-ref" aria-label="SFR-экономика (справка)">
        <h4 className="tstudio-sfr-ref-title">SFR-экономика (справка)</h4>
        <p className="tstudio-sfr-ref-hint">
          Базовый SFR-DB по упражнениям программы; в рекомендациях выше SFR и Δ пересчитаны под выбранную цель.
        </p>
        <LedgerTable
          columns={REFERENCE_COLUMNS}
          rows={referenceRows}
          rowKey={(row) => row.exerciseId}
          ariaLabel="SFR-экономика упражнений"
          empty="Нет данных SFR для упражнений программы."
        />
        <p className="tstudio-sfr-ref-legend">
          SFR = Стимул / (ЛокУст + СисУст). Тир S — идеальный баланс, A — отличный, B — средний, C — высокоутомляемый.
        </p>
      </section>

      <Note source="SFR-DB приложения · Maeo 2023 (идея)">
        SFR и профиль сопротивления — ориентир (SFR-DB приложения / оценка по названию); длина (lengthened) — Maeo 2023
        (идея), не индивидуальный прогноз.
      </Note>
    </div>
  );
};

export default SfrSwapCard;
