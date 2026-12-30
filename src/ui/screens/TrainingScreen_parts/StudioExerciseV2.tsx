/** StudioExerciseV2.tsx — панель «Каталог упражнений v2» студии «Упражнение».
 *
 * Включает движки E-01 (каталог, 897 упражнений free-exercise-db, Unlicense)
 * и E-04 (прескрипция под зал: double progression из истории или честный шаг
 * зала без выдуманного веса). История — живой дневник `he_workout_log_v2`,
 * профиль зала — активный профиль `gym-profile.engine`.
 * Направление «Тренировочный журнал мастера»: примитивы StudioKit, классы
 * `.tstudio-exv2-*`, токены темы, 44px-цели, без нативных select/checkbox.
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  catalogV2Stats,
  equipmentLabelRu,
  exerciseV2Alternatives,
  getExerciseV2,
  getExerciseV2Enrichment,
  loadExerciseCatalogV2,
  muscleLabelRu,
  searchExerciseCatalogV2,
  type ExerciseV2,
  type ExerciseV2Filters,
  type ExerciseV2Pattern,
} from '../../../engines/studios/exercise-catalog-v2.engine';
import {
  buildPrescriptionV2,
  type PrescriptionHistorySet,
  type PrescriptionV2Input,
  type PrescriptionV2Result,
} from '../../../engines/studios/exercise-prescription-v2.engine';
import { activeGymProfile } from '../../../engines/gym-profile.engine';
import {
  ActionRow,
  EmptyState,
  Field,
  InlineNumber,
  LedgerTable,
  MetricFigure,
  Note,
  SegTextTabs,
  StageTitle,
  StatusTag,
  StudioWorkbench,
  Worksheet,
  type LedgerColumn,
  type SegTabItem,
} from './StudioKit';
import './TrainingStudio.css';
import './StudioExerciseV2.css';

export interface StudioExerciseV2Props {
  onClose?: () => void;
  onUse?: (ex: ExerciseV2) => void;
}

const DASH = '—';
const PAGE_SIZE = 24;
const SEARCH_CHUNK = 200;
const WORKOUT_LOG_KEY = 'he_workout_log_v2';

/* ── Локальные RU-словари (как в ExerciseDetailPage) ─────────────────────── */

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

const CATEGORY_RU: Record<string, string> = {
  cardio: 'кардио',
  'olympic weightlifting': 'тяжёлая атлетика',
  plyometrics: 'плиометрика',
  powerlifting: 'пауэрлифтинг',
  strength: 'силовое',
  stretching: 'растяжка',
  strongman: 'стронгмен',
};

/** Подписи фильтра «Тип» (category) в заголовочном регистре (тег карточки — CATEGORY_RU). */
const CATEGORY_FILTER_RU: Record<string, string> = {
  strength: 'Сила',
  stretching: 'Растяжка',
  plyometrics: 'Плиометрия',
  powerlifting: 'Пауэрлифтинг',
  cardio: 'Кардио',
  'olympic weightlifting': 'Тяжёлая атлетика',
  strongman: 'Стронгмен',
};

/** Коарс-паттерн (эвристика движка) → русская подпись. */
const PATTERN_RU: Record<ExerciseV2Pattern, string> = {
  squat: 'Присед',
  hinge: 'Наклон (hinge)',
  push: 'Жим',
  pull: 'Тяга',
  core: 'Кор',
  carry: 'Переноска',
  isolation: 'Изоляция',
  other: 'Другое',
};

const FORCE_FILTER_OPTIONS: { id: string; label: string }[] = [
  { id: 'push', label: 'Жим' },
  { id: 'pull', label: 'Тяга' },
  { id: 'static', label: 'Статика' },
];

const PATTERN_FILTER_OPTIONS: { id: ExerciseV2Pattern; label: string }[] = [
  { id: 'squat', label: PATTERN_RU.squat },
  { id: 'hinge', label: PATTERN_RU.hinge },
  { id: 'push', label: PATTERN_RU.push },
  { id: 'pull', label: PATTERN_RU.pull },
  { id: 'core', label: PATTERN_RU.core },
  { id: 'carry', label: PATTERN_RU.carry },
  { id: 'isolation', label: PATTERN_RU.isolation },
  { id: 'other', label: PATTERN_RU.other },
];

/** Профиль сопротивления (ориентир) → подпись тега карточки. */
const PROFILE_RU: Record<string, string> = {
  lengthened: 'растянутая позиция (lengthened)',
  short: 'пик (short)',
  mid: 'средняя (mid)',
};

const SFR_FILTER_MIN = 4;

const SOURCE_LABEL: Record<PrescriptionV2Result['source'], string> = {
  history: 'из истории (double progression)',
  'gym-step': 'шаг из профиля зала, вес не выдуман',
  bodyweight: 'своё тело, вес не выдуман',
  no_data: 'нет данных',
};

function sourceTone(source: PrescriptionV2Result['source']): 'ok' | 'warn' | 'neutral' {
  if (source === 'history') return 'ok';
  if (source === 'gym-step') return 'warn';
  return 'neutral';
}

function translate(map: Record<string, string>, raw: string | null | undefined): string {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!value) return '';
  return map[value.toLowerCase()] || value;
}

/* ── Форматирование (детерминированное, русская локаль) ─────────────────── */

function fmtNum(v: number | null | undefined, digits = 2): string {
  if (v == null || typeof v !== 'number' || !Number.isFinite(v)) return DASH;
  const factor = 10 ** digits;
  const rounded = Math.round(v * factor) / factor;
  const raw = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(digits).replace(/0+$/, '').replace(/\.$/, '');
  return raw.replace('.', ',');
}

/* ── Живой дневник he_workout_log_v2 → история подходов ────────────────── */

type PrescriptionHistory = NonNullable<PrescriptionV2Input['history']>;

function normName(value: string): string {
  return value.trim().toLowerCase().replace(/ё/g, 'е');
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

interface HistoryIndex {
  byName: Map<string, PrescriptionHistorySet[]>;
  names: string[];
}

const WARMUP_SET_TYPES = new Set(['warmup', 'warm-up', 'warm_up', 'разминка']);

/** Разминочный подход (как normalizeWorkoutSetType в workout-logger.engine) — не история. */
function isWarmupSet(set: Record<string, unknown>): boolean {
  if (typeof set.setType !== 'string') return false;
  return WARMUP_SET_TYPES.has(set.setType.trim().toLowerCase());
}

interface HistoryDisplay {
  name: string;
  latest: string;
}

/** История рабочих подходов по нормализованному имени + отображаемые имена дневника. */
function loadHistoryIndex(): HistoryIndex {
  const byName = new Map<string, PrescriptionHistorySet[]>();
  const display = new Map<string, HistoryDisplay>();
  try {
    if (typeof localStorage === 'undefined') return { byName, names: [] };
    const raw = localStorage.getItem(WORKOUT_LOG_KEY);
    if (!raw) return { byName, names: [] };
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return { byName, names: [] };
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const workout = item as Record<string, unknown>;
      const date = typeof workout.date === 'string' ? workout.date.trim() : '';
      const exercises = Array.isArray(workout.exercises) ? workout.exercises : [];
      for (const rawEx of exercises) {
        if (!rawEx || typeof rawEx !== 'object') continue;
        const ex = rawEx as Record<string, unknown>;
        const displayName = typeof ex.exerciseName === 'string' ? ex.exerciseName.trim() : '';
        const name = normName(displayName);
        if (!name) continue;
        const sets = Array.isArray(ex.sets) ? ex.sets : [];
        for (const rawSet of sets) {
          if (!rawSet || typeof rawSet !== 'object') continue;
          const set = rawSet as Record<string, unknown>;
          if (isWarmupSet(set)) continue;
          const weightKg = finiteNumber(set.weightKg) ?? finiteNumber(set.weight);
          const reps = finiteNumber(set.reps);
          if (weightKg === null || reps === null || weightKg <= 0 || reps <= 0) continue;
          const entry: PrescriptionHistorySet = { date, weightKg, reps };
          if (set.rirMissing !== true) {
            const rir = finiteNumber(set.rir);
            if (rir !== null && rir >= 0 && rir <= 10) entry.rir = rir;
          }
          const rpe = finiteNumber(set.rpe);
          if (rpe !== null && rpe >= 1 && rpe <= 10) entry.rpe = rpe;
          const list = byName.get(name);
          if (list) list.push(entry);
          else byName.set(name, [entry]);
          const meta = display.get(name);
          if (!meta) {
            display.set(name, { name: displayName, latest: date });
          } else if (date > meta.latest || (date === meta.latest && displayName.localeCompare(meta.name, 'ru') < 0)) {
            meta.latest = date;
            meta.name = displayName;
          }
        }
      }
    }
  } catch {
    return { byName, names: [] };
  }
  const names = Array.from(display.values())
    .sort((a, b) => {
      if (a.latest !== b.latest) return a.latest < b.latest ? 1 : -1;
      return a.name.localeCompare(b.name, 'ru');
    })
    .map((d) => d.name);
  return { byName, names };
}

/* ── Фильтры (кнопки с aria-pressed, без нативных select/checkbox) ──────── */

function ChipGroup({
  label,
  hook,
  value,
  options,
  onChange,
}: {
  label: string;
  hook: string;
  value: string;
  options: { id: string; label: string }[];
  onChange: (id: string) => void;
}) {
  return (
    <div className="tstudio-exv2-chips" role="group" aria-label={label} data-exv2={hook}>
      <button type="button" className="tstudio-exv2-chip" aria-pressed={value === ''} onClick={() => onChange('')}>
        Все
      </button>
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          className="tstudio-exv2-chip"
          aria-pressed={value === opt.id}
          onClick={() => onChange(value === opt.id ? '' : opt.id)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

type LevelFilterId = 'all' | 'beginner' | 'intermediate' | 'expert';
type MechanicFilterId = 'all' | 'compound' | 'isolation';

const LEVEL_FILTER_TABS: SegTabItem<LevelFilterId>[] = [
  { id: 'all', label: 'Все' },
  { id: 'beginner', label: 'Новичок' },
  { id: 'intermediate', label: 'Средний' },
  { id: 'expert', label: 'Продвинутый' },
];

const MECHANIC_FILTER_TABS: SegTabItem<MechanicFilterId>[] = [
  { id: 'all', label: 'Все' },
  { id: 'compound', label: 'Многосуставное' },
  { id: 'isolation', label: 'Односуставное' },
];

const WARMUP_COLUMNS: LedgerColumn<PrescriptionV2Result['warmup'][number]>[] = [
  { key: 'pct', label: '% от рабочего', align: 'right', render: (row) => `${row.pct}%` },
  { key: 'weight', label: 'Вес, кг', align: 'right', render: (row) => fmtNum(row.weightKg, 2) },
  { key: 'reps', label: 'Повторы', align: 'right', render: (row) => `${row.reps}` },
];

/* ── Компонент ─────────────────────────────────────────────────────────── */

export const StudioExerciseV2: React.FC<StudioExerciseV2Props> = ({ onClose, onUse }) => {
  const catalog = useMemo(() => loadExerciseCatalogV2(), []);
  const stats = useMemo(() => catalogV2Stats(), []);

  const [query, setQuery] = useState('');
  const [muscle, setMuscle] = useState('');
  const [equipment, setEquipment] = useState('');
  const [level, setLevel] = useState('');
  const [mechanic, setMechanic] = useState('');
  const [force, setForce] = useState('');
  const [category, setCategory] = useState('');
  const [pattern, setPattern] = useState('');
  const [sfr4, setSfr4] = useState(false);
  const [lengthenedOnly, setLengthenedOnly] = useState(false);
  const [unilateralOnly, setUnilateralOnly] = useState(false);
  const [axialFree, setAxialFree] = useState(false);
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [repsTarget, setRepsTarget] = useState(8);
  const [setsTarget, setSetsTarget] = useState(3);
  const [historyPick, setHistoryPick] = useState('');

  const historyIndex = useMemo(() => loadHistoryIndex(), []);
  const gymProfile = useMemo(() => {
    try {
      return activeGymProfile();
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    setVisible(PAGE_SIZE);
  }, [
    query,
    muscle,
    equipment,
    level,
    mechanic,
    force,
    category,
    pattern,
    sfr4,
    lengthenedOnly,
    unilateralOnly,
    axialFree,
  ]);

  useEffect(() => {
    setHistoryPick('');
  }, [selectedId]);

  // Каталог ищется чанками по 200: лимит движка — 200, так что чанки дают
  // полный точный счёт «Найдено N из 897» без обрезки и без своей логики фильтров.
  const matches = useMemo(() => {
    const filters: ExerciseV2Filters = {};
    if (muscle) filters.muscle = muscle;
    if (equipment) filters.equipment = equipment;
    if (level) filters.level = level;
    if (mechanic) filters.mechanic = mechanic;
    if (force) filters.force = force;
    if (category) filters.category = category;
    if (pattern) filters.pattern = pattern;
    if (axialFree) filters.axialFree = true;
    if (lengthenedOnly) filters.lengthened = true;
    if (unilateralOnly) filters.unilateral = true;
    if (sfr4) filters.sfrMin = SFR_FILTER_MIN;
    const q = query.trim();
    if (q) filters.query = q;
    const out: ExerciseV2[] = [];
    for (let i = 0; i < catalog.length; i += SEARCH_CHUNK) {
      const part = searchExerciseCatalogV2({ ...filters, limit: SEARCH_CHUNK }, catalog.slice(i, i + SEARCH_CHUNK));
      if (part.length > 0) out.push(...part);
    }
    return out;
  }, [
    catalog,
    query,
    muscle,
    equipment,
    level,
    mechanic,
    force,
    category,
    pattern,
    axialFree,
    lengthenedOnly,
    unilateralOnly,
    sfr4,
  ]);

  const shown = useMemo(() => matches.slice(0, visible), [matches, visible]);

  const muscleOptions = useMemo(() => stats.muscles.map((m) => ({ id: m, label: muscleLabelRu(m) })), [stats]);
  const equipmentOptions = useMemo(
    () => stats.equipment.map((eq) => ({ id: eq, label: equipmentLabelRu(eq) })),
    [stats],
  );
  const categoryOptions = useMemo(
    () =>
      (stats.categories ?? [])
        .map((c) => (typeof c === 'string' ? c.trim() : ''))
        .filter((c) => c !== '')
        .map((c) => ({ id: c, label: CATEGORY_FILTER_RU[c.toLowerCase()] ?? c })),
    [stats],
  );

  const levelFilter: LevelFilterId =
    level === 'beginner' || level === 'intermediate' || level === 'expert' ? level : 'all';
  const mechanicFilter: MechanicFilterId = mechanic === 'compound' || mechanic === 'isolation' ? mechanic : 'all';
  const hasEnrichmentFilter = pattern !== '' || sfr4 || lengthenedOnly || unilateralOnly || axialFree;

  const selected = useMemo(() => (selectedId ? (getExerciseV2(selectedId) ?? null) : null), [selectedId]);
  const selectedEnrichment = useMemo(() => (selected ? getExerciseV2Enrichment(selected) : null), [selected]);

  const alternatives = useMemo(() => (selected ? exerciseV2Alternatives(selected.id) : []), [selected]);

  const tagItems = useMemo(() => {
    if (!selected) return [];
    const out: { key: string; text: string }[] = [];
    if (selected.equipment) {
      const eq = equipmentLabelRu(selected.equipment);
      if (eq) out.push({ key: 'equipment', text: `Оборудование: ${eq}` });
    }
    const mechanicLabel = translate(MECHANIC_RU, selected.mechanic);
    if (mechanicLabel) out.push({ key: 'mechanic', text: `Механика: ${mechanicLabel}` });
    const levelLabel = translate(LEVEL_RU, selected.level);
    if (levelLabel) out.push({ key: 'level', text: `Уровень: ${levelLabel}` });
    const categoryLabel = translate(CATEGORY_RU, selected.category);
    if (categoryLabel) out.push({ key: 'category', text: `Категория: ${categoryLabel}` });
    const forceLabel = translate(FORCE_RU, selected.force);
    if (forceLabel) out.push({ key: 'force', text: `Усилие: ${forceLabel}` });
    if (selectedEnrichment) {
      const enr = selectedEnrichment;
      out.push({ key: 'pattern', text: `Паттерн: ${PATTERN_RU[enr.pattern]} (ориентир)` });
      if (enr.sfr !== null) {
        out.push({
          key: 'sfr',
          text: `SFR ${fmtNum(enr.sfr, 1)}/5 (${enr.profileSource === 'data' ? 'данные' : 'оценка'})`,
        });
      }
      out.push({ key: 'profile', text: PROFILE_RU[enr.resistanceProfile] ?? enr.resistanceProfile });
      if (enr.unilateral) out.push({ key: 'unilateral', text: 'одностороннее' });
      if (enr.axialLoad) out.push({ key: 'axial', text: 'осевая нагрузка' });
      if (enr.legacyId) out.push({ key: 'legacy', text: 'Есть в основном каталоге' });
    }
    return out;
  }, [selected, selectedEnrichment]);

  const primaryRu = useMemo(
    () => (selected ? selected.primary.map((m) => muscleLabelRu(m)).filter(Boolean) : []),
    [selected],
  );
  const secondaryRu = useMemo(
    () => (selected ? selected.secondary.map((m) => muscleLabelRu(m)).filter(Boolean) : []),
    [selected],
  );
  const instructions = useMemo(
    () => (selected ? selected.instructions.map((s) => (typeof s === 'string' ? s.trim() : '')).filter(Boolean) : []),
    [selected],
  );

  type HistoryMode = 'auto-matched' | 'auto-none' | 'manual';

  const historyState = useMemo<{
    mode: HistoryMode;
    displayName: string;
    sets: PrescriptionHistory;
  }>(() => {
    if (!selected) return { mode: 'auto-none', displayName: '', sets: [] };
    const selectedKey = normName(selected.name);
    const manualKey = historyPick ? normName(historyPick) : '';
    if (manualKey && historyIndex.byName.has(manualKey)) {
      return {
        mode: 'manual',
        displayName: historyIndex.names.find((n) => normName(n) === manualKey) ?? historyPick,
        sets: historyIndex.byName.get(manualKey) ?? [],
      };
    }
    if (historyIndex.byName.has(selectedKey)) {
      return {
        mode: 'auto-matched',
        displayName: historyIndex.names.find((n) => normName(n) === selectedKey) ?? selected.name,
        sets: historyIndex.byName.get(selectedKey) ?? [],
      };
    }
    return { mode: 'auto-none', displayName: '', sets: [] };
  }, [historyIndex, selected, historyPick]);

  const history = historyState.sets;
  const activeHistoryKey = !selected
    ? ''
    : historyState.mode === 'manual'
      ? normName(historyPick)
      : historyState.mode === 'auto-matched'
        ? normName(selected.name)
        : '';

  const prescription = useMemo<PrescriptionV2Result | null>(() => {
    if (!selected) return null;
    return buildPrescriptionV2({
      exerciseName: selected.name,
      goal: 'hypertrophy',
      level: 'intermediate',
      repsTarget,
      setsTarget,
      history,
      gym: gymProfile,
      bodyweightExercise: selected.equipment === 'body only',
    });
  }, [selected, repsTarget, setsTarget, history, gymProfile]);

  return (
    <div className="tstudio-exv2" data-exv2="root">
      <StudioWorkbench>
        {onClose ? (
          <div className="tstudio-exv2-back-row">
            <button type="button" className="tstudio-btn" data-exv2="back" onClick={onClose}>
              ← Назад к лаборатории
            </button>
          </div>
        ) : null}

        <StageTitle
          title="Каталог упражнений v2"
          hint={`Источник: free-exercise-db (Unlicense) · ${stats.total} записей. Поиск, карточка и прескрипция под зал — локально, без сети.`}
        />

        <Worksheet
          label="Поиск и фильтры"
          desc="Мышца, оборудование, вектор силы, тип, паттерн, уровень, механика и SFR"
        >
          <div className="tstudio-exv2-controls">
            <Field label="Поиск" htmlFor="exv2-search">
              <input
                id="exv2-search"
                type="search"
                className="tstudio-input"
                data-exv2="search"
                aria-label="Поиск по каталогу упражнений v2"
                placeholder="Например, Bench Press или присед"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </Field>
            <div className="tstudio-exv2-filter-block">
              <div className="tstudio-exv2-filter-title">Мышца</div>
              <ChipGroup
                label="Фильтр по мышце"
                hook="filter-muscle"
                value={muscle}
                options={muscleOptions}
                onChange={setMuscle}
              />
            </div>
            <div className="tstudio-exv2-filter-block">
              <div className="tstudio-exv2-filter-title">Оборудование</div>
              <ChipGroup
                label="Фильтр по оборудованию"
                hook="filter-equipment"
                value={equipment}
                options={equipmentOptions}
                onChange={setEquipment}
              />
            </div>
            <div className="tstudio-exv2-filter-block">
              <div className="tstudio-exv2-filter-title">Уровень</div>
              <SegTextTabs
                items={LEVEL_FILTER_TABS}
                value={levelFilter}
                onChange={(id) => setLevel(id === 'all' ? '' : id)}
                ariaLabel="Фильтр по уровню"
                idPrefix="exv2-level-filter"
              />
            </div>
            <div className="tstudio-exv2-filter-block">
              <div className="tstudio-exv2-filter-title">Механика</div>
              <SegTextTabs
                items={MECHANIC_FILTER_TABS}
                value={mechanicFilter}
                onChange={(id) => setMechanic(id === 'all' ? '' : id)}
                ariaLabel="Фильтр по механике"
                idPrefix="exv2-mechanic-filter"
              />
            </div>
            <div className="tstudio-exv2-filter-block">
              <div className="tstudio-exv2-filter-title">Вектор силы</div>
              <ChipGroup
                label="Фильтр по вектору силы"
                hook="filter-force"
                value={force}
                options={FORCE_FILTER_OPTIONS}
                onChange={setForce}
              />
            </div>
            {categoryOptions.length > 0 ? (
              <div className="tstudio-exv2-filter-block">
                <div className="tstudio-exv2-filter-title">Тип</div>
                <ChipGroup
                  label="Фильтр по типу упражнения"
                  hook="filter-category"
                  value={category}
                  options={categoryOptions}
                  onChange={setCategory}
                />
              </div>
            ) : null}
            <div className="tstudio-exv2-filter-block">
              <div className="tstudio-exv2-filter-title">Паттерн</div>
              <ChipGroup
                label="Фильтр по паттерну движения (ориентир)"
                hook="filter-pattern"
                value={pattern}
                options={PATTERN_FILTER_OPTIONS}
                onChange={setPattern}
              />
            </div>
            <div className="tstudio-exv2-filter-block">
              <div className="tstudio-exv2-filter-title">Дополнительно</div>
              <div className="tstudio-exv2-chips" role="group" aria-label="Дополнительные фильтры (ориентир)">
                <button
                  type="button"
                  className="tstudio-exv2-chip"
                  data-exv2="toggle-sfr4"
                  aria-pressed={sfr4}
                  onClick={() => setSfr4((v) => !v)}
                >
                  SFR ≥ 4
                </button>
                <button
                  type="button"
                  className="tstudio-exv2-chip"
                  data-exv2="toggle-lengthened"
                  aria-pressed={lengthenedOnly}
                  onClick={() => setLengthenedOnly((v) => !v)}
                >
                  Растянутая позиция (lengthened)
                </button>
                <button
                  type="button"
                  className="tstudio-exv2-chip"
                  data-exv2="toggle-unilateral"
                  aria-pressed={unilateralOnly}
                  onClick={() => setUnilateralOnly((v) => !v)}
                >
                  Унилатеральные
                </button>
                <button
                  type="button"
                  className="tstudio-exv2-chip"
                  data-exv2="toggle-axial-free"
                  aria-pressed={axialFree}
                  onClick={() => setAxialFree((v) => !v)}
                >
                  Без осевой нагрузки
                </button>
              </div>
            </div>
            {hasEnrichmentFilter ? (
              <p className="tstudio-small tstudio-muted tstudio-exv2-enrich-hint" data-exv2="enrichment-hint">
                Паттерн/SFR/профиль — ориентир (эвристика приложения и bb-sfr-db).
              </p>
            ) : null}
            <p className="tstudio-small tstudio-muted" data-exv2="count" aria-live="polite">
              Найдено {matches.length} из {stats.total}
            </p>
          </div>
        </Worksheet>

        <Worksheet label="Каталог v2" desc="Нажмите на упражнение — откроется карточка и прескрипция">
          {matches.length === 0 ? (
            <EmptyState title="Ничего не найдено" hint="Измените запрос или сбросьте фильтры." />
          ) : (
            <>
              <ul className="tstudio-exv2-list" role="list" aria-label="Упражнения каталога v2" data-exv2="list">
                {shown.map((ex) => {
                  const meta = [
                    ex.equipment ? equipmentLabelRu(ex.equipment) : '',
                    ...ex.primary.map((m) => muscleLabelRu(m)),
                  ]
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <li key={ex.id}>
                      <button
                        type="button"
                        className="tstudio-exv2-item"
                        data-exv2="item"
                        data-exv2-id={ex.id}
                        aria-pressed={selectedId === ex.id}
                        onClick={() => setSelectedId(ex.id)}
                      >
                        <span className="tstudio-exv2-item-name">{ex.name}</span>
                        <span className="tstudio-exv2-item-meta">{meta || 'нет данных'}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {matches.length > shown.length ? (
                <ActionRow>
                  <button
                    type="button"
                    className="tstudio-btn"
                    data-exv2="more"
                    onClick={() => setVisible((v) => v + PAGE_SIZE)}
                  >
                    Показать ещё
                  </button>
                </ActionRow>
              ) : null}
            </>
          )}
        </Worksheet>

        <Worksheet label="Карточка упражнения" desc="Данные каталога v2 (free-exercise-db)">
          {selected ? (
            <div className="tstudio-exv2-card" data-exv2="card" data-exv2-card-id={selected.id}>
              <h3 className="tstudio-exv2-card-title" data-exv2="card-title">
                {selected.name}
              </h3>
              {tagItems.length > 0 ? (
                <div className="tstudio-exv2-tags" role="list" aria-label="Характеристики упражнения v2">
                  {tagItems.map((tag) => (
                    <span className="tstudio-exv2-tag" role="listitem" key={tag.key}>
                      <StatusTag>{tag.text}</StatusTag>
                    </span>
                  ))}
                </div>
              ) : null}
              <div className="tstudio-exv2-enrich-note" data-exv2="enrichment-note">
                <Note tone="neutral">Паттерн/профиль — ориентир, не норматив.</Note>
              </div>
              <div className="tstudio-exv2-muscles" data-exv2="card-muscles">
                <div className="tstudio-exv2-muscle-row">
                  <span className="tstudio-exv2-muscle-k">Основные мышцы</span>
                  <span className="tstudio-exv2-muscle-v">
                    {primaryRu.length > 0 ? (
                      primaryRu.map((m, i) => (
                        <span className="tstudio-exv2-muscle-chip" data-role="primary" key={`${m}-${i}`}>
                          {m}
                        </span>
                      ))
                    ) : (
                      <span className="tstudio-exv2-none">нет данных</span>
                    )}
                  </span>
                </div>
                <div className="tstudio-exv2-muscle-row">
                  <span className="tstudio-exv2-muscle-k">Дополнительные мышцы</span>
                  <span className="tstudio-exv2-muscle-v">
                    {secondaryRu.length > 0 ? (
                      secondaryRu.map((m, i) => (
                        <span className="tstudio-exv2-muscle-chip" data-role="secondary" key={`${m}-${i}`}>
                          {m}
                        </span>
                      ))
                    ) : (
                      <span className="tstudio-exv2-none">нет данных</span>
                    )}
                  </span>
                </div>
              </div>
              <div className="tstudio-exv2-instructions">
                <h4 className="tstudio-exv2-subhead" data-exv2="instructions-title">
                  Инструкция · free-exercise-db (EN)
                </h4>
                {instructions.length > 0 ? (
                  <ol className="tstudio-exv2-steps" data-exv2="instructions">
                    {instructions.map((step, i) => (
                      <li key={`${i}-${step.slice(0, 24)}`}>{step}</li>
                    ))}
                  </ol>
                ) : (
                  <div data-exv2="instructions-empty">
                    <EmptyState title="нет данных" hint="В источнике нет шагов инструкции для этого упражнения." />
                  </div>
                )}
              </div>
              <div className="tstudio-exv2-alts" data-exv2="alts">
                <h4 className="tstudio-exv2-subhead">Альтернативы (v2)</h4>
                {alternatives.length > 0 ? (
                  <div className="tstudio-exv2-alt-list" role="group" aria-label="Альтернативы упражнения v2">
                    {alternatives.map((alt) => (
                      <button
                        key={alt.id}
                        type="button"
                        className="tstudio-btn tstudio-exv2-alt"
                        data-exv2="alt"
                        data-exv2-alt-id={alt.id}
                        onClick={() => setSelectedId(alt.id)}
                      >
                        {alt.name}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="tstudio-small tstudio-muted">Альтернативы: нет данных</p>
                )}
              </div>
              {onUse ? (
                <div className="tstudio-exv2-use">
                  <button
                    type="button"
                    className="tstudio-btn"
                    data-kind="primary"
                    data-exv2="use"
                    onClick={() => onUse(selected)}
                  >
                    Выбрать в лаборатории
                  </button>
                </div>
              ) : null}
            </div>
          ) : (
            <EmptyState
              title="Упражнение не выбрано"
              hint="Выберите строку каталога — карточка и прескрипция появятся здесь."
            />
          )}
        </Worksheet>

        <Worksheet label="Прескрипция под зал (v2)" desc="Вес не выдумывается: история double progression или шаг зала">
          {!selected || !prescription ? (
            <EmptyState title="Нужно выбрать упражнение" hint="Прескрипция считается для выбранного упражнения v2." />
          ) : (
            <div className="tstudio-exv2-rx" data-exv2="prescription">
              <div className="tstudio-exv2-rx-controls">
                <div className="tstudio-grid-2">
                  <InlineNumber
                    label="Повторы (цель)"
                    value={repsTarget}
                    onChange={setRepsTarget}
                    min={1}
                    max={30}
                    step={1}
                    unit="повт"
                  />
                  <InlineNumber
                    label="Подходы"
                    value={setsTarget}
                    onChange={setSetsTarget}
                    min={1}
                    max={10}
                    step={1}
                    unit="сет"
                  />
                </div>
              </div>
              <div className="tstudio-exv2-history" data-exv2="rx-history">
                <div
                  className="tstudio-exv2-history-current tstudio-small"
                  data-exv2="rx-history-current"
                  data-mode={historyState.mode}
                >
                  {historyState.mode === 'auto-none' ? (
                    <span>
                      {historyIndex.names.length === 0
                        ? 'В дневнике пока нет записей подходов'
                        : 'В дневнике нет упражнения с таким названием (дневник хранит русские названия). Выберите упражнение дневника вручную:'}
                    </span>
                  ) : (
                    <span>
                      История из дневника: «{historyState.displayName}» · {historyState.sets.length} подходов
                    </span>
                  )}
                  {historyState.mode === 'manual' ? (
                    <button
                      type="button"
                      className="tstudio-btn tstudio-exv2-history-reset"
                      data-exv2="rx-history-reset"
                      onClick={() => setHistoryPick('')}
                    >
                      Сбросить выбор (авто)
                    </button>
                  ) : null}
                </div>
                {historyIndex.names.length > 0 ? (
                  <div
                    className="tstudio-exv2-history-list"
                    data-exv2="rx-history-list"
                    role="group"
                    aria-label="Упражнения из дневника для истории прескрипции"
                  >
                    {historyIndex.names.map((name) => (
                      <button
                        key={name}
                        type="button"
                        className="tstudio-exv2-chip tstudio-exv2-history-opt"
                        data-exv2="rx-history-opt"
                        aria-pressed={activeHistoryKey !== '' && normName(name) === activeHistoryKey}
                        onClick={() => setHistoryPick(name)}
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
              <div className="tstudio-exv2-figures" role="group" aria-label={`Прескрипция v2: ${selected.name}`}>
                <div data-exv2="rx-weight" data-state={prescription.weightKg == null ? 'none' : 'value'}>
                  <MetricFigure
                    value={prescription.weightKg != null ? fmtNum(prescription.weightKg, 2) : DASH}
                    unit={prescription.weightKg != null ? 'кг' : undefined}
                    label="Рабочий вес"
                    hint={prescription.weightKg == null ? 'нет данных — нужна история или инвентарь зала' : undefined}
                    tone={prescription.weightKg == null ? 'warn' : 'signal'}
                  />
                </div>
                <div data-exv2="rx-volume" data-sets={prescription.sets} data-reps={prescription.reps}>
                  <MetricFigure value={`${prescription.sets} × ${prescription.reps}`} label="Подходы × повторы" />
                </div>
                <div data-exv2="rx-step">
                  <MetricFigure value={fmtNum(prescription.weightStepKg, 2)} unit="кг" label="Шаг веса" />
                </div>
              </div>
              <div className="tstudio-exv2-rx-meta">
                <div className="tstudio-kv" data-exv2="rx-source" data-source={prescription.source}>
                  <span className="tstudio-kv-k">Источник веса</span>
                  <span className="tstudio-kv-v">
                    <StatusTag tone={sourceTone(prescription.source)}>{SOURCE_LABEL[prescription.source]}</StatusTag>
                  </span>
                </div>
                <div className="tstudio-kv" data-exv2="rx-reason">
                  <span className="tstudio-kv-k">Почему так</span>
                  <span className="tstudio-kv-v">{prescription.reason}</span>
                </div>
                <div className="tstudio-kv" data-exv2="rx-rounding">
                  <span className="tstudio-kv-k">Округление</span>
                  <span className="tstudio-kv-v">{prescription.rounding}</span>
                </div>
              </div>
              {prescription.weightKg == null ? (
                <Note tone="warn">
                  {prescription.source === 'bodyweight'
                    ? 'Упражнение с собственным весом: добавочный вес не выдумывается — запишите подходы с добавленным весом.'
                    : 'Рабочий вес не выдуман: нет истории подходов по упражнению. Запишите подходы в дневник — вес подтянется из истории.'}
                </Note>
              ) : null}
              <div className="tstudio-exv2-rx-block" data-exv2="rx-warmup">
                <h4 className="tstudio-exv2-subhead">Разминка (warm-up ramp)</h4>
                <LedgerTable
                  ariaLabel={`Разминочные подходы: ${selected.name}`}
                  columns={WARMUP_COLUMNS}
                  rows={prescription.warmup}
                  rowKey={(row, i) => `${row.pct}-${row.weightKg}-${i}`}
                  empty={
                    selected.equipment === 'body only'
                      ? 'Для упражнений с собственным весом разминочная лесенка не рассчитывается.'
                      : 'Разминочные подходы не рассчитаны — нет рабочего веса из истории.'
                  }
                />
              </div>
            </div>
          )}
        </Worksheet>
      </StudioWorkbench>
    </div>
  );
};

export default StudioExerciseV2;
