import React, { useMemo, useState } from 'react';
import './library-zone.css';
import {
  ARM_ONLY_LAB_IDS,
  EXERCISE_LAB_CATALOG,
  LAB_MAIN_COUNT,
  getLabExerciseById,
  isArmOnlyLabExercise,
} from '../../../core/exercise-catalog-lab';
import { getExerciseBio } from '../../../data/exercise-biomechanics-db';
import { PopupSelect } from '../SRCBBScreen_parts/TrainingPopups';
import {
  GROUP_RU,
  GROUP_ICON,
  EQUIP_RU,
  BodyMapSVG,
  muscleToRegion,
  broadGroupOf,
  equipmentListOf,
} from './ExerciseLabShared';
import { getLabResistanceProfile } from '../../../engines/lab-exercise-profile.engine';
import { ExerciseMedia } from './ExerciseMedia';
import { readLabAthleteCtx, readLabPlanBundle, diagnoseLabWithPlan, useLabRefresh } from './lab-athlete-ctx';
import type { Exercise } from '../../../core/types';

const MUSCLE_GROUPS = ['chest', 'back', 'legs', 'shoulders', 'arms', 'core'] as const;
const DIFF_RU: Record<string, string> = { beginner: 'Начальное', intermediate: 'Среднее', advanced: 'Продвинутое' };
const EQUIP_ICON: Record<string, string> = {
  barbell: '🏋️',
  dumbbell: '💪',
  machine: '⚙️',
  cable: '🔗',
  bodyweight: '🧘',
  band: '🟢',
  kettlebell: '🟤',
  smith: '⚒️',
  plate: '🥏',
  suspension: '🪢',
};

const PATTERN_RU: Record<string, string> = {
  squat: 'Присед',
  hinge: 'Тяга',
  horizontal_push: 'Горизонт. жим',
  vertical_push: 'Вертик. жим',
  horizontal_pull: 'Горизонт. тяга',
  vertical_pull: 'Вертик. тяга',
  lunge: 'Выпады',
  carry: 'Переноска',
  rotation: 'Ротация',
  anti_rotation: 'Анти-ротация',
  anti_extension: 'Анти-экстензия',
  anti_lateral_flexion: 'Анти-латер. сгиб',
  hip_extension: 'Экстензия бедра',
  knee_flexion: 'Сгибание колена',
  elbow_flexion: 'Сгибание локтя',
  elbow_extension: 'Разгибание локтя',
  shoulder_abduction: 'Отведение плеча',
  shoulder_flexion: 'Сгибание плеча',
  plantar_flexion: 'Сгибание стопы',
  dorsiflexion: 'Разгибание стопы',
  spinal_flexion: 'Сгибание позвоночника',
  spinal_extension: 'Разгибание позвоночника',
  // ARM-паттерны (армрестлинг / армлифтинг)
  cupping: 'Сгибание кисти (cup)',
  wrist_extension: 'Разгибание кисти',
  rising: 'Rising (подъём)',
  ulnar_deviation: 'Локтевое отклонение',
  radial_deviation: 'Лучевое отклонение',
  pronation: 'Пронация',
  supination: 'Супинация',
  hammer_curl: 'Молотковый сгиб',
  bicep_curl: 'Сгибание на бицепс',
  side_press: 'Боковой жим',
  back_drag: 'Back-drag (тяга)',
  shoulder_internal: 'Внутренняя ротация плеча',
  core_anchor: 'Якорь кором',
  grip_support: 'Удержание хвата',
  grip_pinch: 'Щипковый хват',
  grip_crush: 'Сжимающий хват (crush)',
  legs_anchor: 'Якорь ногами',
};

const TORQUE_RU: Record<string, string> = {
  bottom_peak: 'Пик в нижней точке',
  midrange_peak: 'Пик в середине',
  top_peak: 'Пик в верхней точке',
  uniform: 'Равномерно',
};

const CATEGORY_RU: Record<string, string> = {
  powerlifting: 'Пауэрлифтинг',
  bodybuilding: 'Бодибилдинг',
  weightlifting: 'Тяжёлая атлетика',
  strongman: 'Стронгмен',
  accessory: 'Вспомогательное',
  rehab: 'Реабилитация',
  cardio: 'Кардио',
};

const RISK_COLOR: Record<string, string> = { low: '#22c55e', medium: '#f59e0b', high: '#ef4444' };
const LOAD_COLOR: Record<string, string> = { low: '#22c55e', medium: '#f59e0b', high: '#ef4444' };

const ExerciseLabCatalog: React.FC<{
  onSelectExercise?: (ex: Exercise) => void;
}> = ({ onSelectExercise }) => {
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState('all');
  const [source, setSource] = useState<'all' | 'main' | 'arm'>('all');
  const [type, setType] = useState('all');
  const [equipment, setEquipment] = useState('all');
  const [difficulty, setDifficulty] = useState('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [visible, setVisible] = useState(40);
  // ── Фильтры сворачиваются: за панелью должен быть виден сам список упражнений ──
  const [showFilters, setShowFilters] = useState(false);

  const filtered = useMemo(() => {
    let list = EXERCISE_LAB_CATALOG;
    if (source === 'main') list = list.filter((e) => !isArmOnlyLabExercise(e));
    if (source === 'arm') list = list.filter((e) => isArmOnlyLabExercise(e));
    if (group !== 'all') list = list.filter((e) => broadGroupOf(e.group) === group);
    if (type !== 'all') list = list.filter((e) => e.type === type);
    if (equipment !== 'all') list = list.filter((e) => equipmentListOf(e).includes(equipment));
    if (difficulty !== 'all') list = list.filter((e) => e.difficulty === difficulty);
    if (search.trim()) {
      const s = search.toLowerCase();
      list = list.filter(
        (e) =>
          e.name.toLowerCase().includes(s) ||
          (e.targetMuscle || '').toLowerCase().includes(s) ||
          (e.technique || '').toLowerCase().includes(s),
      );
    }
    return list;
  }, [search, group, source, type, equipment, difficulty]);

  // Epic F: контекст атлета (дешево — один раз на фильтры) + тик против staleness.
  const labTick = useLabRefresh();
  const labCtx = useMemo(() => {
    try {
      return readLabAthleteCtx();
    } catch {
      return null;
    }
  }, [search, group, source, type, equipment, difficulty, labTick]);
  const labBundle = useMemo(() => {
    try {
      return labCtx ? readLabPlanBundle(labCtx) : null;
    } catch {
      return null;
    }
  }, [labCtx, search, group, source, type, equipment, difficulty, labTick]);

  const selectedEx = useMemo(() => (selectedId ? getLabExerciseById(selectedId) : undefined), [selectedId]);
  const selectedBio = useMemo(() => (selectedId ? getExerciseBio(selectedId) : null), [selectedId]);
  // 🗺 Карта работающих мышц (primary/secondary → регионы тела).
  const primaryRegions = useMemo(
    () =>
      selectedBio
        ? [...new Set((selectedBio.primaryMuscles || []).map(muscleToRegion).filter((r) => r !== 'other'))]
        : [],
    [selectedBio],
  );
  const secondaryRegions = useMemo(
    () =>
      selectedBio
        ? [...new Set((selectedBio.secondaryMuscles || []).map(muscleToRegion).filter((r) => r !== 'other'))]
        : [],
    [selectedBio],
  );
  const visibleList = useMemo(
    () => filtered.slice(0, group !== 'all' || source === 'arm' ? filtered.length : visible),
    [filtered, group, source, visible],
  );

  // Epic F + добивка 6 + добивка-2 п.1: SFR/профиль — всегда; диагноз-чип с
  // план-контекстом — только при плане (честно).
  const labMap = useMemo(() => {
    const map = new Map<
      string,
      {
        sfr: number | null;
        profile: string;
        estimated: boolean;
        dx: number | null;
        bio: ReturnType<typeof getExerciseBio>;
      }
    >();
    for (const e of visibleList) {
      try {
        const p = getLabResistanceProfile({ id: e.id, name: e.name });
        let dx: number | null = null;
        if (labCtx && labBundle) {
          try {
            dx = diagnoseLabWithPlan(labBundle, labCtx, { id: e.id, name: e.name, group: e.group }).d.score;
          } catch {
            dx = null;
          }
        }
        map.set(e.id, {
          sfr: p.sfr,
          profile: p.profile,
          estimated: p.source === 'estimated',
          dx,
          bio: getExerciseBio(e.id),
        });
      } catch {
        /* noop */
      }
    }
    return map;
  }, [visibleList, labCtx, labBundle]);

  // Счётчики по группам: сразу видно, что в «Груди» не 3-4 упражнения, а десятки.
  const groupCounts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const e of EXERCISE_LAB_CATALOG) {
      const g = broadGroupOf(e.group);
      if (g) m[g] = (m[g] ?? 0) + 1;
    }
    return m;
  }, []);
  const groupOptions = [
    { id: 'all', label: `Все группы (${EXERCISE_LAB_CATALOG.length})` },
    ...MUSCLE_GROUPS.map((g) => ({ id: g, label: `${GROUP_RU[g]} (${groupCounts[g] ?? 0})` })),
  ];
  // Быстрые чипы групп мышц: та же группа, что и в PopupSelect «Группа» (одно состояние group).
  const groupChips = [
    { id: 'all', label: 'Все', count: EXERCISE_LAB_CATALOG.length, icon: '' },
    ...MUSCLE_GROUPS.map((g) => ({
      id: g as string,
      label: GROUP_RU[g] ?? g,
      count: groupCounts[g] ?? 0,
      icon: GROUP_ICON[g] ?? '',
    })),
  ];
  // Фильтр источника: основной каталог (FULL, 681) / ARM-only (армрестлинг и армлифтинг).
  const sourceChips: Array<{
    id: 'all' | 'main' | 'arm';
    label: string;
    count: number;
    icon: string;
    aria: string;
  }> = [
    {
      id: 'all',
      label: 'Все',
      count: EXERCISE_LAB_CATALOG.length,
      icon: '📚',
      aria: `Все (${EXERCISE_LAB_CATALOG.length})`,
    },
    {
      id: 'main',
      label: 'Основной каталог',
      count: LAB_MAIN_COUNT,
      icon: '🏋️',
      aria: `Основной каталог (${LAB_MAIN_COUNT})`,
    },
    {
      id: 'arm',
      label: 'Армрестлинг и армлифтинг (ARM-only)',
      count: ARM_ONLY_LAB_IDS.size,
      icon: '🤼',
      aria: 'Армрестлинг и армлифтинг (ARM-only)',
    },
  ];
  const typeOptions = [
    { id: 'all', label: 'Все типы' },
    { id: 'compound', label: 'Базовые' },
    { id: 'isolation', label: 'Изолирующие' },
  ];
  const equipOptions = [
    { id: 'all', label: 'Весь инвентарь' },
    ...Array.from(new Set(EXERCISE_LAB_CATALOG.flatMap((e) => equipmentListOf(e))))
      .sort()
      .map((eq) => ({ id: eq, label: EQUIP_RU[eq] || eq })),
  ];
  const diffOptions = [
    { id: 'all', label: 'Любая сложность' },
    { id: 'beginner', label: 'Начальные' },
    { id: 'intermediate', label: 'Средние' },
    { id: 'advanced', label: 'Продвинутые' },
  ];

  const filterReset = () => setVisible(40);
  const activeFilters =
    (search.trim() ? 1 : 0) +
    (group !== 'all' ? 1 : 0) +
    (source !== 'all' ? 1 : 0) +
    (type !== 'all' ? 1 : 0) +
    (equipment !== 'all' ? 1 : 0) +
    (difficulty !== 'all' ? 1 : 0);
  const resetFilters = () => {
    setSearch('');
    setGroup('all');
    setSource('all');
    setType('all');
    setEquipment('all');
    setDifficulty('all');
    setVisible(40);
  };

  return (
    <div className="train-exlabcatalog lib-exlab">
      <div className="lib-title">🏋️ Каталог упражнений</div>
      <div className="lib-intro">
        Полный каталог упражнений ({EXERCISE_LAB_CATALOG.length}) с фильтрами, биомеханикой, техникой и распределением
        нагрузки. Включая армрестлинг и армлифтинг (ARM-only: {ARM_ONLY_LAB_IDS.size}). Кликните по упражнению для
        полной информации.
      </div>

      {/* Поиск всегда виден: фильтры по умолчанию свёрнуты */}
      <input
        className="lib-search"
        type="text"
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setVisible(40);
        }}
        placeholder="🔍 Поиск по названию, мышце, технике..."
        aria-label="Поиск упражнений"
      />

      {/* Быстрые чипы групп мышц: горизонтальная лента, live-apply */}
      <div className="lib-gchips" role="group" aria-label="Быстрый фильтр по группам мышц">
        {groupChips.map((chip) => {
          const active = group === chip.id;
          return (
            <button
              key={chip.id}
              type="button"
              className="lib-gchip"
              data-testid={`lab-group-chip-${chip.id}`}
              aria-pressed={active}
              style={{ minHeight: 44 }}
              onClick={() => {
                setGroup(chip.id);
                filterReset();
              }}
            >
              {chip.icon && (
                <span className="lib-gchip-icon" aria-hidden="true">
                  {chip.icon}
                </span>
              )}
              <span className="lib-gchip-label">{chip.label}</span>
              <span className="lib-gchip-count">{chip.count}</span>
            </button>
          );
        })}
      </div>

      {/* Фильтр источника: основной каталог / ARM-only */}
      <div className="lib-gchips" role="group" aria-label="Фильтр по источнику каталога" data-testid="lab-source-chips">
        {sourceChips.map((chip) => {
          const active = source === chip.id;
          return (
            <button
              key={chip.id}
              type="button"
              className="lib-gchip"
              data-testid={`lab-source-chip-${chip.id}`}
              aria-pressed={active}
              aria-label={chip.aria}
              style={{ minHeight: 44 }}
              onClick={() => {
                setSource(chip.id);
                filterReset();
              }}
            >
              {chip.icon && (
                <span className="lib-gchip-icon" aria-hidden="true">
                  {chip.icon}
                </span>
              )}
              <span className="lib-gchip-label">{chip.label}</span>
              <span className="lib-gchip-count">{chip.count}</span>
            </button>
          );
        })}
      </div>

      {/* Фильтры сворачиваются — список должен быть виден сразу */}
      <button
        type="button"
        className="lib-filter-toggle"
        aria-expanded={showFilters}
        aria-label={showFilters ? 'Скрыть фильтры' : 'Показать фильтры'}
        onClick={() => setShowFilters((v) => !v)}
      >
        <span>
          {showFilters ? '▾' : '▸'} 🎛 Фильтры{activeFilters > 0 ? ` · ${activeFilters} акт.` : ''}
        </span>
        <span>{filtered.length} упр.</span>
      </button>

      {activeFilters > 0 && filtered.length > 0 && (
        <button type="button" className="lib-btn lib-btn-ghost lib-btn-sm lib-btn-block" onClick={resetFilters}>
          ✕ Сбросить фильтры
        </button>
      )}

      <div className="lib-filters" style={{ display: showFilters ? 'block' : 'none' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <PopupSelect
            label="Группа"
            value={group}
            options={groupOptions}
            onChange={(v) => {
              setGroup(v);
              filterReset();
            }}
          />
          <PopupSelect
            label="Тип"
            value={type}
            options={typeOptions}
            onChange={(v) => {
              setType(v);
              filterReset();
            }}
          />
          <PopupSelect
            label="Инвентарь"
            value={equipment}
            options={equipOptions}
            onChange={(v) => {
              setEquipment(v);
              filterReset();
            }}
          />
          <PopupSelect
            label="Сложность"
            value={difficulty}
            options={diffOptions}
            onChange={(v) => {
              setDifficulty(v);
              filterReset();
            }}
          />
        </div>
      </div>

      {/* Список упражнений */}
      <div className="lib-list">
        {visibleList.map((ex) => {
          const isSelected = selectedEx?.id === ex.id;
          const eqs = equipmentListOf(ex);
          const equipIcon = EQUIP_ICON[eqs[0] ?? ''] || '📦';
          const bio = labMap.get(ex.id)?.bio ?? null;
          const lab = labMap.get(ex.id);
          return (
            <div
              key={ex.id}
              className="lib-excard"
              data-sel={isSelected ? 'true' : 'false'}
              role="button"
              tabIndex={0}
              aria-expanded={isSelected}
              onClick={() => setSelectedId((cur) => (cur === ex.id ? null : ex.id))}
              onKeyDown={(e) => {
                if (e.target !== e.currentTarget) return;
                if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
                  e.preventDefault();
                  setSelectedId((cur) => (cur === ex.id ? null : ex.id));
                }
              }}
            >
              {/* Сводная строка */}
              <div className="lib-excard-main">
                <span className="lib-exicon" aria-hidden="true">
                  {ex.type === 'compound' ? '🔩' : '🎯'}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    className="lib-exname"
                    style={isSelected ? { color: 'var(--lz-accent, var(--accent, #00e68a))' } : undefined}
                  >
                    {ex.name}
                  </div>
                  <div className="lib-exbadges">
                    <span className="lib-badge">
                      {equipIcon} {eqs.map((x) => EQUIP_RU[x] || x).join('/') || '—'}
                    </span>
                    <span className="lib-badge">{GROUP_RU[broadGroupOf(ex.group)] ?? ex.group ?? ''}</span>
                    {isArmOnlyLabExercise(ex) && (
                      <span className="lib-badge lib-badge-violet" data-arm-badge="true">
                        🤼 ARM
                      </span>
                    )}
                    <span
                      className={`lib-badge ${
                        ex.jointStress === 'high'
                          ? 'lib-badge-danger'
                          : ex.jointStress === 'med'
                            ? 'lib-badge-warn'
                            : 'lib-badge-accent'
                      }`}
                    >
                      {ex.jointStress === 'high' ? '⚠ сустав' : ex.jointStress === 'med' ? 'средне' : '✓ сустав'}
                    </span>
                    {lab && (
                      <>
                        {lab.sfr != null && <span className="lib-badge lib-badge-accent">SFR {lab.sfr}</span>}
                        <span className="lib-badge">
                          {`${lab.profile === 'lengthened' ? 'растянут.' : lab.profile === 'short' ? 'пик.' : 'серед.'}${lab.estimated ? '~' : ''}`}
                        </span>
                        {lab.dx != null && (
                          <span
                            className={`lib-badge ${
                              lab.dx >= 70 ? 'lib-badge-accent' : lab.dx >= 45 ? 'lib-badge-warn' : 'lib-badge-danger'
                            }`}
                          >
                            {lab.dx >= 70 ? '✓' : lab.dx >= 45 ? '⚠' : '🚫'} {lab.dx}
                          </span>
                        )}
                      </>
                    )}
                    {bio && (
                      <span
                        className={`lib-badge ${
                          bio.riskProfile === 'low'
                            ? 'lib-badge-accent'
                            : bio.riskProfile === 'medium'
                              ? 'lib-badge-warn'
                              : 'lib-badge-danger'
                        }`}
                      >
                        {bio.riskProfile === 'low' ? '✓ риск' : bio.riskProfile === 'medium' ? '⚠ риск' : '🛑 риск'}
                      </span>
                    )}
                  </div>
                </div>
                <span
                  aria-hidden="true"
                  style={{
                    color: isSelected
                      ? 'var(--lz-accent, var(--accent, #00e68a))'
                      : 'var(--lz-text-3, rgba(255,255,255,0.54))',
                    transition: 'transform 0.15s',
                    transform: isSelected ? 'rotate(180deg)' : 'none',
                    fontSize: 12,
                  }}
                >
                  ▼
                </span>
              </div>

              {/* ПОЛНАЯ КАРТОЧКА */}
              {isSelected && (
                <div className="lib-exdetail">
                  <div data-bb="exercise-media-slot" style={{ marginBottom: 8 }}>
                    <ExerciseMedia exerciseId={ex.id} exerciseName={ex.name} muscle={broadGroupOf(ex.group)} />
                  </div>
                  <div className="lib-exbadges">
                    <span className="lib-badge lib-badge-accent">
                      {ex.type === 'compound' ? '🔩 Базовое' : '🎯 Изолирующее'}
                    </span>
                    {ex.difficulty && (
                      <span
                        className={`lib-badge ${
                          ex.difficulty === 'advanced'
                            ? 'lib-badge-danger'
                            : ex.difficulty === 'intermediate'
                              ? 'lib-badge-warn'
                              : 'lib-badge-accent'
                        }`}
                      >
                        {DIFF_RU[ex.difficulty]}
                      </span>
                    )}
                    <span className="lib-badge lib-badge-violet">Усталость: {ex.fatigueCost}/10</span>
                    {ex.targetMuscle && <span className="lib-badge lib-badge-pink">🎯 {ex.targetMuscle}</span>}
                    {ex.movementPattern && (
                      <span className="lib-badge">📐 {PATTERN_RU[ex.movementPattern] || ex.movementPattern}</span>
                    )}
                    {ex.movementType && (
                      <span className="lib-badge lib-badge-violet">
                        {ex.movementType === 'competition_lift' ? '🏆 Соревновательное' : ex.movementType}
                      </span>
                    )}
                    {bio?.isCompetition && <span className="lib-badge lib-badge-warn">🏆 Competition</span>}
                    {bio?.isUnilateral && <span className="lib-badge lib-badge-accent">1️⃣ Унилатеральное</span>}
                  </div>

                  {/* 🗺 Карта работающих мышц (из демо-панели ПЛ-авто) */}
                  {selectedBio && (primaryRegions.length > 0 || secondaryRegions.length > 0) && (
                    <div className="lib-exnote" style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <BodyMapSVG primary={primaryRegions} secondary={secondaryRegions} size={72} />
                      <div style={{ minWidth: 0 }}>
                        <b>🗺 Карта работающих мышц:</b>
                        <div>• Основные: {primaryRegions.map((r) => GROUP_RU[r] || r).join(', ') || '—'}</div>
                        <div>• Вспомогательные: {secondaryRegions.map((r) => GROUP_RU[r] || r).join(', ') || '—'}</div>
                      </div>
                    </div>
                  )}

                  {/* Техника выполнения */}
                  {ex.technique && (
                    <div className="lib-exnote">
                      <b>🎯 Техника:</b> {ex.technique}
                    </div>
                  )}

                  {/* Комментарии */}
                  {ex.comments && (
                    <div className="lib-exnote">
                      <b>💡 Комментарии:</b> {ex.comments}
                    </div>
                  )}

                  {/* Дефолтные параметры сет/повт/отдых/RIR */}
                  {(ex.sets || ex.reps || ex.rest || ex.rir) && (
                    <div className="lib-exnote">
                      <b>📋 Дефолт:</b> {ex.sets ? `${ex.sets}×` : ''}
                      {ex.reps ? `${ex.reps} повт` : ''}
                      {ex.rir !== undefined ? ` RIR${ex.rir}` : ''}
                      {ex.rest ? ` · отдых ${ex.rest}с` : ''}
                      {ex.weight ? ` · ${ex.weight}кг` : ''}
                    </div>
                  )}

                  {/* Спец-форматы: дроп-сет, backoff, peakContraction, stretchPhase */}
                  {(ex.dropSet ||
                    ex.backoffSet ||
                    ex.peakContraction ||
                    ex.stretchPhase ||
                    ex.pauseSeconds ||
                    ex.setFormat) && (
                    <div className="lib-exnote">
                      <b>⚡ Спец-форматы:</b>
                      {ex.dropSet && <span> Drop-set{ex.dropSetReps ? ` (${ex.dropSetReps})` : ''}</span>}
                      {ex.backoffSet && <span> Backoff-set</span>}
                      {ex.peakContraction && <span> Пик-сокращение</span>}
                      {ex.stretchPhase && <span> Stretch-фаза</span>}
                      {ex.pauseSeconds ? <span> Пауза {ex.pauseSeconds}с</span> : null}
                      {ex.setFormat && <span> Формат: {String(ex.setFormat)}</span>}
                    </div>
                  )}

                  {/* БИОМЕХАНИКА — полная */}
                  {bio && (
                    <>
                      <div className="lib-bio">
                        <b>🔬 Биомеханика:</b> {CATEGORY_RU[bio.category] || bio.category} ·{' '}
                        {PATTERN_RU[bio.pattern] || bio.pattern} · Крутящий момент:{' '}
                        {TORQUE_RU[bio.torqueProfile] || bio.torqueProfile}
                      </div>

                      {/* Нагрузка на суставы — цветная шкала */}
                      <div
                        className="lib-joints"
                        style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}
                      >
                        {bio.spineLoad && (
                          <div
                            className="lib-stat"
                            style={{
                              background: LOAD_COLOR[bio.spineLoad] + '10',
                              border: `1px solid ${LOAD_COLOR[bio.spineLoad]}30`,
                            }}
                          >
                            <div className="lib-stat-label">🦴 Позвоночник</div>
                            <div className="lib-stat-value" style={{ color: LOAD_COLOR[bio.spineLoad] }}>
                              {bio.spineLoad === 'high' ? 'Высокая' : bio.spineLoad === 'medium' ? 'Средняя' : 'Низкая'}
                            </div>
                          </div>
                        )}
                        {bio.kneeLoad && (
                          <div
                            className="lib-stat"
                            style={{
                              background: LOAD_COLOR[bio.kneeLoad] + '10',
                              border: `1px solid ${LOAD_COLOR[bio.kneeLoad]}30`,
                            }}
                          >
                            <div className="lib-stat-label">🦵 Колено</div>
                            <div className="lib-stat-value" style={{ color: LOAD_COLOR[bio.kneeLoad] }}>
                              {bio.kneeLoad === 'high' ? 'Высокая' : bio.kneeLoad === 'medium' ? 'Средняя' : 'Низкая'}
                            </div>
                          </div>
                        )}
                        {bio.shoulderLoad && (
                          <div
                            className="lib-stat"
                            style={{
                              background: LOAD_COLOR[bio.shoulderLoad] + '10',
                              border: `1px solid ${LOAD_COLOR[bio.shoulderLoad]}30`,
                            }}
                          >
                            <div className="lib-stat-label">💪 Плечо</div>
                            <div className="lib-stat-value" style={{ color: LOAD_COLOR[bio.shoulderLoad] }}>
                              {bio.shoulderLoad === 'high'
                                ? 'Высокая'
                                : bio.shoulderLoad === 'medium'
                                  ? 'Средняя'
                                  : 'Низкая'}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Детальные баллы нагрузки на суставы */}
                      {bio.jointStress && Object.keys(bio.jointStress).length > 0 && (
                        <div className="lib-exnote">
                          <b>📊 Детально:</b>{' '}
                          {Object.entries(bio.jointStress)
                            .map(([k, v]) => `${k} ${v}/10`)
                            .join(' · ')}
                        </div>
                      )}

                      {/* ЦНС и сложность */}
                      <div
                        className="lib-joints"
                        style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}
                      >
                        <div className="lib-stat">
                          <div className="lib-stat-label">🧠 ЦНС</div>
                          <div className="lib-stat-value" style={{ color: 'var(--lz-warning, #f59e0b)' }}>
                            {bio.cnsDemand || 5}/5
                          </div>
                        </div>
                        <div className="lib-stat">
                          <div className="lib-stat-label">📊 Сложность</div>
                          <div className="lib-stat-value">{bio.difficulty}/10</div>
                        </div>
                        <div
                          className="lib-stat"
                          style={{
                            background: RISK_COLOR[bio.riskProfile] + '08',
                            border: `1px solid ${RISK_COLOR[bio.riskProfile]}30`,
                          }}
                        >
                          <div className="lib-stat-label">⚠ Риск</div>
                          <div className="lib-stat-value" style={{ color: RISK_COLOR[bio.riskProfile] }}>
                            {bio.riskProfile === 'low'
                              ? 'Низкий'
                              : bio.riskProfile === 'medium'
                                ? 'Средний'
                                : 'Высокий'}
                          </div>
                        </div>
                      </div>

                      {/* Мышцы: primary / secondary / stabilizers */}
                      {bio.primaryMuscles && bio.primaryMuscles.length > 0 && (
                        <div className="lib-exnote">
                          <b>🎯 Основные:</b> {bio.primaryMuscles.map((m) => GROUP_RU[m] || m).join(', ')}
                        </div>
                      )}
                      {bio.secondaryMuscles && bio.secondaryMuscles.length > 0 && (
                        <div className="lib-exnote">
                          <b>↳ Вспомогательные:</b> {bio.secondaryMuscles.map((m) => GROUP_RU[m] || m).join(', ')}
                        </div>
                      )}
                      {bio.stabilizers && bio.stabilizers.length > 0 && (
                        <div className="lib-exnote">
                          <b>🛡 Стабилизаторы:</b> {bio.stabilizers.map((m) => GROUP_RU[m] || m).join(', ')}
                        </div>
                      )}

                      {/* ROM требования */}
                      {bio.romRequirements && Object.keys(bio.romRequirements).length > 0 && (
                        <div className="lib-exnote">
                          <b>📐 ROM:</b>{' '}
                          {Object.entries(bio.romRequirements)
                            .map(([k, v]) => `${k} ${v}°`)
                            .join(' · ')}
                        </div>
                      )}

                      {/* Технические подсказки */}
                      {bio.techniqueCues && bio.techniqueCues.length > 0 && (
                        <div className="lib-exnote">
                          <b>🎯 Технические подсказки:</b>
                          {bio.techniqueCues.map((cue, ci) => (
                            <div key={ci} style={{ marginLeft: 8 }}>
                              • {cue}
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Замены из биомеханики */}
                      {bio.substitutions && bio.substitutions.length > 0 && (
                        <div className="lib-exnote">
                          <b>🔄 Замены (биомех):</b>{' '}
                          {bio.substitutions
                            .map((s) => {
                              const rep = getLabExerciseById(s);
                              return rep ? rep.name : s;
                            })
                            .join(', ')}
                        </div>
                      )}
                    </>
                  )}

                  {/* Замены из каталога */}
                  {ex.canReplace && ex.canReplace.length > 0 && (
                    <div className="lib-exbadges">
                      <span className="lib-badge">✅ Можно заменить:</span>
                      {ex.canReplace.map((r) => {
                        const rep = getLabExerciseById(r);
                        return rep ? (
                          <span key={r} className="lib-badge lib-badge-accent">
                            {rep.name}
                          </span>
                        ) : null;
                      })}
                    </div>
                  )}

                  {/* Нельзя заменять */}
                  {ex.cannotReplace && ex.cannotReplace.length > 0 && (
                    <div className="lib-exbadges">
                      <span className="lib-badge">🚫 Нельзя заменять:</span>
                      {ex.cannotReplace.map((r) => {
                        const rep = getLabExerciseById(r);
                        return rep ? (
                          <span key={r} className="lib-badge lib-badge-danger">
                            {rep.name}
                          </span>
                        ) : null;
                      })}
                    </div>
                  )}

                  {/* Группа замены */}
                  {ex.substitutionGroup && (
                    <div className="lib-exnote">
                      <b>🔀 Группа замены:</b> {ex.substitutionGroup}
                    </div>
                  )}

                  {/* Кнопка выбора — если в режиме выбора */}
                  {onSelectExercise && (
                    <button
                      type="button"
                      className="lib-pick"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectExercise(ex);
                      }}
                    >
                      ✓ Выбрать это упражнение
                    </button>
                  )}

                  <button
                    type="button"
                    className="lib-collapse"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedId(null);
                    }}
                  >
                    ▲ Свернуть
                  </button>
                </div>
              )}
            </div>
          );
        })}
        {filtered.length === 0 && (
          <div className="lib-empty">
            <span className="lib-empty-icon" aria-hidden="true">
              🔎
            </span>
            <div className="lib-empty-title">Упражнения не найдены</div>
            <div>
              Ничего не совпало с поиском или фильтрами. Измените запрос или сбросьте фильтры — в каталоге{' '}
              {EXERCISE_LAB_CATALOG.length} упражнений.
            </div>
            <button type="button" className="lib-btn lib-btn-ghost lib-btn-sm" onClick={resetFilters}>
              ✕ Сбросить фильтры
            </button>
          </div>
        )}
        {filtered.length > visibleList.length && (
          <button
            type="button"
            className="lib-btn lib-btn-ghost lib-btn-sm lib-btn-block"
            onClick={() => setVisible((v) => v + 40)}
          >
            ▼ Показать ещё ({filtered.length - visibleList.length} из {filtered.length})
          </button>
        )}
      </div>
      {/* Запас прокрутки: конец списка не должен уходить под нижнюю навигацию */}
      <div className="lib-bottom-space" aria-hidden="true" />
    </div>
  );
};

export default ExerciseLabCatalog;
