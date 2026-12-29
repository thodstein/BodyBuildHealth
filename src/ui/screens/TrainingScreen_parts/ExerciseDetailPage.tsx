/** ExerciseDetailPage.tsx — карточка упражнения студии (E-02, E-08).
 *
 * Только представление: упражнение, история и альтернативы приходят пропсами
 * (структурные типы ниже, без импорта движков). Направление «Тренировочный
 * журнал мастера»: примитивы StudioKit, классы `.tstudio-exercise-*`, токены
 * темы, 44px-цели, без нативных select/checkbox. История — честная: без данных
 * показывается пустое состояние, а не придуманные числа.
 */
import React, { useMemo } from 'react';
import { ruCount, RU_DAYS, RU_SETS } from '../../../engines/ru-plural';
import {
  ActionRow,
  BarChart,
  EmptyState,
  LedgerTable,
  MetricRow,
  Note,
  StageTitle,
  StatusTag,
  StudioWorkbench,
  Worksheet,
  type LedgerColumn,
  type MetricItem,
} from './StudioKit';
import './TrainingStudio.css';
import './StudioExerciseExtras.css';

export interface ExerciseDetailExercise {
  id: string;
  name: string;
  force?: string | null;
  level?: string | null;
  mechanic?: string | null;
  equipment?: string | null;
  primary?: string[];
  secondary?: string[];
  category?: string | null;
  instructions?: string[];
}

export interface ExerciseDetailHistory {
  bestE1rm: number | null;
  bestDate?: string | null;
  latestE1rm?: number | null;
  lastDoneDate?: string | null;
  daysSince?: number | null;
  points?: { date: string; e1rm: number }[];
  totalTonnage?: number;
  totalSets?: number;
  prCount?: number;
}

export interface ExerciseDetailAlternative {
  id: string;
  name: string;
  equipment?: string | null;
  primary?: string[];
}

const DASH = '—';

/* ── Локальные RU-словари для значений каталога ─────────────────────────── */

const FORCE_RU: Record<string, string> = {
  push: 'толкающее',
  pull: 'тяговое',
  static: 'статическое',
};

const LEVEL_RU: Record<string, string> = {
  beginner: 'новичок',
  intermediate: 'средний',
  expert: 'продвинутый',
};

const MECHANIC_RU: Record<string, string> = {
  compound: 'многосуставное',
  isolation: 'односуставное',
};

const EQUIPMENT_RU: Record<string, string> = {
  bands: 'резинки',
  barbell: 'штанга',
  'body only': 'своё тело',
  cable: 'блок',
  dumbbell: 'гантели',
  'e-z curl bar': 'EZ-гриф',
  'exercise ball': 'фитбол',
  'foam roll': 'валик',
  kettlebells: 'гири',
  machine: 'тренажёр',
  'medicine ball': 'медбол',
  other: 'другое',
};

const CATEGORY_RU: Record<string, string> = {
  cardio: 'кардио',
  'olympic weightlifting': 'тяжёлая атлетика',
  plyometrics: 'плиометрика',
  powerlifting: 'пауэрлифтинг',
  strength: 'силовое',
  stretching: 'растяжка',
  strongman: 'стронгмен',
};

const MUSCLE_RU: Record<string, string> = {
  abdominals: 'пресс',
  abductors: 'отводящие бедра',
  adductors: 'приводящие бедра',
  biceps: 'бицепс',
  calves: 'голени',
  chest: 'грудь',
  forearms: 'предплечья',
  glutes: 'ягодицы',
  hamstrings: 'бицепс бедра',
  lats: 'широчайшие',
  'lower back': 'поясница',
  'middle back': 'средняя спина',
  neck: 'шея',
  quadriceps: 'квадрицепс',
  shoulders: 'плечи',
  traps: 'трапеции',
  triceps: 'трицепс',
};

function translate(map: Record<string, string>, raw: string | null | undefined): string {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!value) return '';
  return map[value.toLowerCase()] || value;
}

/* ── Форматирование (детерминированное, русская локаль) ─────────────────── */

function fmtNum(v: number | null | undefined, digits = 1): string {
  if (v == null || typeof v !== 'number' || !Number.isFinite(v)) return DASH;
  const factor = 10 ** digits;
  const rounded = Math.round(v * factor) / factor;
  const raw = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(digits).replace(/0+$/, '').replace(/\.$/, '');
  return raw.replace('.', ',');
}

function parseIsoDate(iso: string | null | undefined): [string, string, string] | null {
  if (!iso) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return null;
  return [m[1], m[2], m[3]];
}

function fmtDateShort(iso: string | null | undefined): string {
  const p = parseIsoDate(iso);
  return p ? `${p[2]}.${p[1]}` : iso || DASH;
}

function fmtDateFull(iso: string | null | undefined): string {
  const p = parseIsoDate(iso);
  return p ? `${p[2]}.${p[1]}.${p[0]}` : iso || DASH;
}

function daysSinceText(daysSince: number | null | undefined): string {
  if (daysSince == null || !Number.isFinite(daysSince)) return DASH;
  const days = Math.max(0, Math.round(daysSince));
  if (days === 0) return 'сегодня';
  return `${ruCount(days, RU_DAYS)} назад`;
}

function finiteNumber(v: number | null | undefined): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function historyHasData(history?: ExerciseDetailHistory | null): history is ExerciseDetailHistory {
  if (!history) return false;
  if (finiteNumber(history.bestE1rm)) return true;
  if (Array.isArray(history.points) && history.points.length > 0) return true;
  if (finiteNumber(history.totalTonnage) && history.totalTonnage > 0) return true;
  if (finiteNumber(history.totalSets) && history.totalSets > 0) return true;
  if (finiteNumber(history.prCount) && history.prCount > 0) return true;
  if (finiteNumber(history.daysSince)) return true;
  if (finiteNumber(history.latestE1rm)) return true;
  return false;
}

const POINT_COLUMNS: LedgerColumn<{ date: string; e1rm: number }>[] = [
  { key: 'date', label: 'Дата', render: (p) => fmtDateFull(p.date) },
  { key: 'e1rm', label: 'e1RM, кг', align: 'right', render: (p) => fmtNum(p.e1rm, 1) },
];

export const ExerciseDetailPage: React.FC<{
  exercise: ExerciseDetailExercise;
  history?: ExerciseDetailHistory | null;
  alternatives?: ExerciseDetailAlternative[];
  onBack?: () => void;
  onSubstitute?: (id: string) => void;
  onAddCustom?: () => void;
  onOpenBiomechanics?: () => void;
}> = ({ exercise, history, alternatives, onBack, onSubstitute, onAddCustom, onOpenBiomechanics }) => {
  const tagItems = useMemo(() => {
    const out: { key: string; text: string }[] = [];
    const equipment = translate(EQUIPMENT_RU, exercise.equipment);
    if (equipment) out.push({ key: 'equipment', text: `Оборудование: ${equipment}` });
    const mechanic = translate(MECHANIC_RU, exercise.mechanic);
    if (mechanic) out.push({ key: 'mechanic', text: `Механика: ${mechanic}` });
    const level = translate(LEVEL_RU, exercise.level);
    if (level) out.push({ key: 'level', text: `Уровень: ${level}` });
    const category = translate(CATEGORY_RU, exercise.category);
    if (category) out.push({ key: 'category', text: `Категория: ${category}` });
    const force = translate(FORCE_RU, exercise.force);
    if (force) out.push({ key: 'force', text: `Усилие: ${force}` });
    return out;
  }, [exercise]);

  const primaryMuscles = useMemo(
    () => (Array.isArray(exercise.primary) ? exercise.primary : []).map((m) => translate(MUSCLE_RU, m)).filter(Boolean),
    [exercise.primary],
  );
  const secondaryMuscles = useMemo(
    () =>
      (Array.isArray(exercise.secondary) ? exercise.secondary : []).map((m) => translate(MUSCLE_RU, m)).filter(Boolean),
    [exercise.secondary],
  );
  const instructions = useMemo(
    () =>
      (Array.isArray(exercise.instructions) ? exercise.instructions : [])
        .map((s) => (typeof s === 'string' ? s.trim() : ''))
        .filter(Boolean),
    [exercise.instructions],
  );

  const historyData = historyHasData(history) ? history : null;
  const points = useMemo(
    () =>
      historyData && Array.isArray(historyData.points)
        ? historyData.points.filter((p) => p && typeof p.date === 'string' && finiteNumber(p.e1rm))
        : [],
    [historyData],
  );
  const chartData = useMemo(
    () =>
      points.slice(-12).map((p) => ({
        label: fmtDateShort(p.date),
        value: p.e1rm,
      })),
    [points],
  );

  const historyMetrics: MetricItem[] = useMemo(() => {
    if (!historyData) return [];
    const best = finiteNumber(historyData.bestE1rm) ? historyData.bestE1rm : null;
    const lastText = finiteNumber(historyData.daysSince)
      ? daysSinceText(historyData.daysSince)
      : historyData.lastDoneDate
        ? fmtDateFull(historyData.lastDoneDate)
        : DASH;
    const totalTonnage = finiteNumber(historyData.totalTonnage) ? historyData.totalTonnage : null;
    const totalSets = finiteNumber(historyData.totalSets) ? historyData.totalSets : null;
    const prCount = finiteNumber(historyData.prCount) ? historyData.prCount : null;
    return [
      {
        label: 'Лучший e1RM',
        value: best != null ? fmtNum(best, 1) : DASH,
        unit: best != null ? 'кг' : undefined,
        hint: historyData.bestDate ? `от ${fmtDateFull(historyData.bestDate)}` : undefined,
      },
      { label: 'Последний раз', value: lastText },
      {
        label: 'PR',
        value: prCount != null ? fmtNum(prCount, 0) : DASH,
      },
      {
        label: 'Тоннаж',
        value: totalTonnage != null ? fmtNum(totalTonnage, 0) : DASH,
        unit: totalTonnage != null ? 'кг' : undefined,
        hint: totalSets != null ? ruCount(totalSets, RU_SETS) : undefined,
      },
    ];
  }, [historyData]);

  const altList = useMemo(
    () => (Array.isArray(alternatives) ? alternatives.filter((a) => a && a.id && a.name) : []),
    [alternatives],
  );

  return (
    <StudioWorkbench className="tstudio-exercise-detail">
      {onBack ? (
        <div>
          <button type="button" className="tstudio-exercise-back" onClick={onBack}>
            ← К упражнению
          </button>
        </div>
      ) : null}

      <StageTitle title={exercise.name || 'Упражнение'} />

      {tagItems.length > 0 ? (
        <div className="tstudio-exercise-tags" role="list" aria-label="Характеристики упражнения">
          {tagItems.map((tag) => (
            <span className="tstudio-exercise-tag" role="listitem" key={tag.key}>
              <StatusTag>{tag.text}</StatusTag>
            </span>
          ))}
        </div>
      ) : null}

      <Worksheet label="Мышцы" desc="Основные и вспомогательные группы">
        <div className="tstudio-exercise-muscles">
          <div className="tstudio-exercise-muscle-row">
            <span className="tstudio-exercise-muscle-k">Основные</span>
            <span className="tstudio-exercise-muscle-v">
              {primaryMuscles.length > 0 ? (
                primaryMuscles.map((m, i) => (
                  <span className="tstudio-exercise-muscle-chip" data-role="primary" key={`${m}-${i}`}>
                    {m}
                  </span>
                ))
              ) : (
                <span className="tstudio-exercise-none">Не указаны</span>
              )}
            </span>
          </div>
          <div className="tstudio-exercise-muscle-row">
            <span className="tstudio-exercise-muscle-k">Дополнительные</span>
            <span className="tstudio-exercise-muscle-v">
              {secondaryMuscles.length > 0 ? (
                secondaryMuscles.map((m, i) => (
                  <span className="tstudio-exercise-muscle-chip" data-role="secondary" key={`${m}-${i}`}>
                    {m}
                  </span>
                ))
              ) : (
                <span className="tstudio-exercise-none">Нет</span>
              )}
            </span>
          </div>
        </div>
      </Worksheet>

      <Worksheet label="Техника" desc="Пошаговые инструкции">
        {instructions.length > 0 ? (
          <ol className="tstudio-exercise-steps">
            {instructions.map((step, i) => (
              <li key={`${i}-${step.slice(0, 24)}`}>{step}</li>
            ))}
          </ol>
        ) : (
          <EmptyState title="Инструкции не добавлены" hint="Добавьте описание техники, если это ваше упражнение." />
        )}
      </Worksheet>

      <Note tone="warn">Не диагноз; при боли остановитесь и обратитесь к врачу</Note>

      <Worksheet label="История" desc="e1RM, PR и тоннаж из дневника тренировок">
        {!historyData ? (
          <EmptyState
            title="История появится после тренировок"
            hint="Запишите подходы в дневник — e1RM, график и таблица появятся здесь."
          />
        ) : (
          <>
            <MetricRow ariaLabel={`История упражнения: ${exercise.name}`} items={historyMetrics} />
            {chartData.length > 0 ? (
              <div className="tstudio-exercise-chart">
                <BarChart
                  ariaLabel={`e1RM по датам: ${exercise.name}`}
                  unit="кг"
                  data={chartData}
                  formatValue={(v) => `${fmtNum(v, 1)} кг`}
                />
              </div>
            ) : null}
            <LedgerTable
              ariaLabel={`Точки e1RM: ${exercise.name}`}
              className="tstudio-exercise-ledger"
              columns={POINT_COLUMNS}
              rows={points}
              rowKey={(p, i) => `${p.date}-${i}`}
              empty="Точек e1RM пока нет"
            />
          </>
        )}
      </Worksheet>

      {altList.length > 0 ? (
        <Worksheet label="Альтернативы" desc="Чем заменить упражнение">
          <ul className="tstudio-exercise-alt-list">
            {altList.map((alt) => {
              const metaParts: string[] = [];
              const eq = translate(EQUIPMENT_RU, alt.equipment);
              if (eq) metaParts.push(eq);
              for (const m of Array.isArray(alt.primary) ? alt.primary : []) {
                const ru = translate(MUSCLE_RU, m);
                if (ru) metaParts.push(ru);
              }
              return (
                <li className="tstudio-exercise-alt-item" key={alt.id}>
                  <div className="tstudio-exercise-alt-main">
                    <span className="tstudio-exercise-alt-name">{alt.name}</span>
                    <span className="tstudio-exercise-alt-meta">{metaParts.length ? metaParts.join(' · ') : DASH}</span>
                  </div>
                  {onSubstitute ? (
                    <button
                      type="button"
                      className="tstudio-btn tstudio-exercise-alt-btn"
                      onClick={() => onSubstitute(alt.id)}
                    >
                      Заменить
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </Worksheet>
      ) : null}

      {onOpenBiomechanics || onAddCustom ? (
        <ActionRow>
          {onOpenBiomechanics ? (
            <button type="button" className="tstudio-btn" data-kind="primary" onClick={onOpenBiomechanics}>
              Открыть в Биомеханике
            </button>
          ) : null}
          {onAddCustom ? (
            <button type="button" className="tstudio-btn" onClick={onAddCustom}>
              Добавить своё упражнение
            </button>
          ) : null}
        </ActionRow>
      ) : null}
    </StudioWorkbench>
  );
};

export default ExerciseDetailPage;
