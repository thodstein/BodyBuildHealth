import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './library-zone.css';
import { FULL_PROGRAM_LIBRARY } from '../../../engines/complete-program-library.engine';
import type { FullProgram, ProgramDay } from '../../../engines/complete-program-library.engine';
import { MANUAL_STORAGE_KEYS } from '../../../engines/manual-constructor/manual-storage';
import { applyToPlanner, getPlannerApply } from './planner-bridge';
import { saveNativeJsonBackup } from '../../../core/native-bridge';
import { programToCycleTemplate } from '../../../engines/bb/cycle-to-plan';
import { useOriginalPrograms } from './useOriginalPrograms';
import { getBbCycleLibraryPrograms } from './manual-library-sources';
import {
  GOAL_FILTER_OPTIONS,
  WOMENS_PROGRAMS,
  CUSTOM_PROGRAMS,
  PROGRAM_LEVEL_MAP,
  PROGRAM_GOAL_MAP,
  PROGRAM_EQUIP_MAP,
} from './programs-data';
import { PHASE_LABELS } from './shared';

type PlanExercise = { name: string; sets: number; reps: number; rir: number };
type ProgramBanner = { kind: 'ok' | 'err'; text: string } | null;

const DAY_NAMES = ['ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ', 'ВС'];

const LEVEL_FILTER_OPTIONS: { value: string; label: string }[] = [
  { value: 'all', label: 'Все' },
  { value: 'beginner', label: 'Начинающий' },
  { value: 'intermediate', label: 'Средний' },
  { value: 'advanced', label: 'Продвинутый' },
  { value: 'enhanced', label: 'Enhanced' },
];

/** Нормализация поисковой строки: регистр и лишние пробелы не важны. */
const normalizeSearch = (value: string): string =>
  String(value || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/** Безопасное чтение JSON-массива из localStorage: битый JSON/не массив → []. */
function readJsonArray(key: string): unknown[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Избранные программы: только строковые id, битый storage → []. */
function readProgramFavs(): string[] {
  const raw = readJsonArray(MANUAL_STORAGE_KEYS.PROGRAM_FAV);
  return Array.from(new Set(raw.filter((x): x is string => typeof x === 'string')));
}

const parseReps = (reps: string | number): number => parseInt(String(reps), 10) || 10;

const toPlanExercise = (ex: { name: string; sets: number; reps: string | number; rir?: number }): PlanExercise => ({
  name: ex.name,
  sets: ex.sets,
  reps: parseReps(ex.reps),
  rir: typeof ex.rir === 'number' && Number.isFinite(ex.rir) ? ex.rir : 2,
});

const collectDayExercises = (days: ProgramDay[] | undefined): PlanExercise[] =>
  (days || []).flatMap((d) => (d.exercises || []).map(toPlanExercise));

const collectProgramExercises = (program: FullProgram): PlanExercise[] =>
  (program.weeks || []).flatMap((w) => collectDayExercises(w.days));

/** Дедуп программ по id (порядок сохраняется). */
function dedupeProgramsById(list: FullProgram[]): FullProgram[] {
  const seen = new Set<string>();
  const out: FullProgram[] = [];
  for (const p of list) {
    if (!p || !p.id || seen.has(p.id)) continue;
    seen.add(p.id);
    out.push(p);
  }
  return out;
}

/** Дедуп упражнений из разных недель по названию: оставляем вариант с максимальными sets/reps/rir. */
function dedupeExercises(list: PlanExercise[]): PlanExercise[] {
  const byName = new Map<string, PlanExercise>();
  for (const ex of list) {
    const key = normalizeSearch(ex.name);
    if (!key) continue;
    const prev = byName.get(key);
    if (!prev) {
      byName.set(key, ex);
      continue;
    }
    const better =
      ex.sets > prev.sets ||
      (ex.sets === prev.sets && ex.reps > prev.reps) ||
      (ex.sets === prev.sets && ex.reps === prev.reps && ex.rir > prev.rir);
    if (better) byName.set(key, ex);
  }
  return [...byName.values()];
}

export const ProgramsTab: React.FC<{
  selectedProgram: string | null;
  setSelectedProgram: (id: string | null) => void;
  onAddToMyTraining?: (exercises: { name: string; sets: number; reps: number; rir: number }[]) => void;
  onLoadToConstructor?: (program: {
    name: string;
    exercises: { name: string; sets: number; reps: number; rir: number }[];
  }) => void;
  goPlannerManual?: () => void;
}> = ({
  selectedProgram: selectedId,
  setSelectedProgram: setSelectedId,
  onAddToMyTraining,
  onLoadToConstructor,
  goPlannerManual,
}) => {
  const [search, setSearch] = useState('');
  const [goalFilter, setGoalFilter] = useState('all');
  const [levelFilter, setLevelFilter] = useState('all');
  const [favOnly, setFavOnly] = useState(false);
  // ── Фильтры сворачиваются: за чипами должны быть видны сами программы ──
  const [showFilters, setShowFilters] = useState(false);
  const [favs, setFavs] = useState<string[]>(readProgramFavs);
  const [detailWeek, setDetailWeek] = useState(1);
  const [expandedDay, setExpandedDay] = useState<number | null>(null);
  const [banner, setBanner] = useState<ProgramBanner>(null);
  const bannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showBanner = useCallback((text: string, kind: 'ok' | 'err' = 'ok') => {
    setBanner({ kind, text });
    if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = setTimeout(() => {
      bannerTimerRef.current = null;
      setBanner(null);
    }, 4000);
  }, []);

  useEffect(
    () => () => {
      if (bannerTimerRef.current) {
        clearTimeout(bannerTimerRef.current);
        bannerTimerRef.current = null;
      }
    },
    [],
  );

  useEffect(() => {
    setDetailWeek(1);
    setExpandedDay(null);
  }, [selectedId]);

  const originalPrograms = useOriginalPrograms();
  // Общая вкладка «Программы»: FULL + женские + авторские + original + BB-циклы LMS.
  // Strength-программы НЕ исключаются (вкладка «Программы» общая, в отличие от ручного планировщика с отдельной ПЛ-вкладкой).
  const allPrograms = useMemo<FullProgram[]>(
    () =>
      dedupeProgramsById([
        ...FULL_PROGRAM_LIBRARY,
        ...WOMENS_PROGRAMS,
        ...CUSTOM_PROGRAMS,
        ...originalPrograms,
        ...getBbCycleLibraryPrograms(),
      ]),
    [originalPrograms],
  );
  const womenPrograms = useMemo<FullProgram[]>(() => dedupeProgramsById(WOMENS_PROGRAMS), []);
  const customPrograms = useMemo<FullProgram[]>(
    () => dedupeProgramsById([...CUSTOM_PROGRAMS, ...originalPrograms]),
    [originalPrograms],
  );
  // Всё, что может быть показано в списке/открыто в детали (включая авторские и женские ветки фильтра).
  const selectablePrograms = useMemo<FullProgram[]>(
    () => dedupeProgramsById([...allPrograms, ...womenPrograms, ...customPrograms]),
    [allPrograms, womenPrograms, customPrograms],
  );
  const favSet = useMemo(() => new Set(favs), [favs]);
  const favCount = useMemo(
    () => selectablePrograms.filter((p) => favSet.has(p.id)).length,
    [selectablePrograms, favSet],
  );
  const normalizedQuery = useMemo(() => normalizeSearch(search), [search]);

  const programs = useMemo(() => {
    let filtered: FullProgram[];
    if (goalFilter === 'women') filtered = womenPrograms;
    else if (goalFilter === 'custom') filtered = customPrograms;
    else if (goalFilter !== 'all') filtered = allPrograms.filter((p) => p.goal === goalFilter);
    else filtered = allPrograms;

    if (levelFilter !== 'all') filtered = filtered.filter((p) => p.level === levelFilter);
    if (favOnly) filtered = filtered.filter((p) => favSet.has(p.id));
    if (normalizedQuery) {
      filtered = filtered.filter((p) => {
        const haystack = normalizeSearch(
          [
            p.name,
            p.description,
            p.author,
            p.type,
            p.goal,
            p.level,
            PROGRAM_GOAL_MAP[p.goal] || '',
            PROGRAM_LEVEL_MAP[p.level] || '',
          ].join(' '),
        );
        return haystack.includes(normalizedQuery);
      });
    }
    return filtered;
  }, [goalFilter, levelFilter, favOnly, normalizedQuery, allPrograms, womenPrograms, customPrograms, favSet]);

  const selected = selectedId ? selectablePrograms.find((p) => p.id === selectedId) || null : null;
  const activeFilters = (goalFilter !== 'all' ? 1 : 0) + (levelFilter !== 'all' ? 1 : 0) + (favOnly ? 1 : 0);
  const hasAnyFilter = activeFilters > 0 || normalizedQuery.length > 0;

  const resetFilters = () => {
    setGoalFilter('all');
    setLevelFilter('all');
    setFavOnly(false);
  };

  const resetAll = () => {
    resetFilters();
    setSearch('');
    setSelectedId(null);
  };

  const toggleFav = (p: FullProgram) => {
    const current = Array.isArray(favs) ? favs : [];
    const next = current.includes(p.id) ? current.filter((id) => id !== p.id) : [...current, p.id];
    // Пишем в localStorage ДО state: при отказе хранилища звезда не загорается.
    try {
      localStorage.setItem(MANUAL_STORAGE_KEYS.PROGRAM_FAV, JSON.stringify(next));
    } catch {
      showBanner('⚠ Не удалось сохранить избранное — локальное хранилище недоступно или переполнено.', 'err');
      return;
    }
    setFavs(next);
  };

  const handleLoadToConstructor = () => {
    if (!selected) return;
    if (!onLoadToConstructor) {
      showBanner('⚠ Загрузка в конструктор недоступна.', 'err');
      return;
    }
    try {
      const allExercises = collectProgramExercises(selected);
      const exercises = dedupeExercises(allExercises);
      if (exercises.length === 0) {
        showBanner('⚠ В программе нет упражнений для загрузки в конструктор.', 'err');
        return;
      }
      onLoadToConstructor({ name: selected.name, exercises });
      goPlannerManual?.();
      showBanner(
        `✅ Загружено в конструктор: ${exercises.length} уникальных упражнений (всего ${allExercises.length} записей по неделям).`,
        'ok',
      );
    } catch (e) {
      showBanner('❌ Не удалось загрузить в конструктор: ' + (e instanceof Error ? e.message : String(e)), 'err');
    }
  };

  const handleSendToBbAuto = () => {
    if (!selected) return;
    try {
      const cycleTpl = programToCycleTemplate(selected);
      applyToPlanner({ kind: 'program', label: selected.name, data: cycleTpl as any });
      // applyToPlanner глотает отказ localStorage — проверяем, что заявка реально записана.
      const applied = getPlannerApply();
      const stored = applied && applied.kind === 'program' && applied.label === selected.name && Boolean(applied.data);
      if (!stored) {
        showBanner('⚠ Не удалось передать программу в ББ-авто — локальное хранилище недоступно.', 'err');
        return;
      }
      showBanner('✅ Отправлено в ББ-авто! Перейдите в Планировщик → ББ-авто.', 'ok');
    } catch (e) {
      showBanner('❌ Ошибка конвертации: ' + (e instanceof Error ? e.message : String(e)), 'err');
    }
  };

  const handleLoadProgram = () => {
    if (!selected) return;
    const prog = {
      id: selected.id,
      name: selected.name,
      goal: selected.goal,
      level: selected.level,
      daysPerWeek: selected.daysPerWeek,
      durationWeeks: selected.durationWeeks,
      description: selected.description,
      weeks: selected.weeks,
      loadedAt: new Date().toISOString(),
    };
    try {
      localStorage.setItem('activeProgram', JSON.stringify(prog));
    } catch {
      showBanner('⚠ Не удалось загрузить программу — локальное хранилище недоступно или переполнено.', 'err');
      return;
    }
    showBanner('✅ Программа загружена!', 'ok');
  };

  const handleSaveToMyPrograms = () => {
    if (!selected) return;
    try {
      const templateWeeks = selected.weeks || [];
      // Если библиотека хранит одну шаблонную неделю, а программа длится N недель —
      // разворачиваем шаблон на весь срок, чтобы MyTrainingTab показал все недели.
      const expandedTemplate = templateWeeks.length === 1 && selected.durationWeeks > 1;
      const rawWeeksPlan = expandedTemplate
        ? Array.from({ length: Math.max(1, Math.floor(selected.durationWeeks)) }, (_, i) => ({
            week: i + 1,
            exercises: collectDayExercises(templateWeeks[0].days),
          }))
        : templateWeeks.map((w) => ({
            week: w.week,
            exercises: collectDayExercises(w.days),
          }));
      // MyTrainingTab.normalizePlans отбрасывает пустые недели — храним только недели с упражнениями,
      // чтобы weekCount/сообщение совпадали с тем, что реально увидит пользователь.
      const weeksPlan = rawWeeksPlan.filter((w) => w.exercises.length > 0);
      if (weeksPlan.length === 0) {
        showBanner('⚠ У программы нет раскрытых недель — сохранение невозможно.', 'err');
        return;
      }
      const exercises = weeksPlan[0].exercises;
      const existing = readJsonArray('myTrainingPlans').filter(
        (p): p is Record<string, unknown> => !!p && typeof p === 'object' && !Array.isArray(p),
      );
      const plan = {
        id: 'prog_' + Date.now(),
        name: selected.name,
        date: new Date().toISOString(),
        exercises,
        weekCount: weeksPlan.length,
        weeksPlan,
      };
      const updated = [...existing, plan];
      try {
        localStorage.setItem('myTrainingPlans', JSON.stringify(updated));
      } catch {
        showBanner('⚠ Не удалось сохранить программу в «Мои программы» — хранилище переполнено или недоступно.', 'err');
        return;
      }
      void saveNativeJsonBackup('bb-my-training-plans.json', updated);
      const expandNote = expandedTemplate ? ` (шаблон развёрнут на ${weeksPlan.length} нед)` : '';
      showBanner(
        `✅ Добавлено в «Мои программы»! Недель: ${weeksPlan.length}, упражнений в 1-й неделе: ${exercises.length}${expandNote}.`,
        'ok',
      );
    } catch {
      showBanner('⚠ Не удалось сохранить программу в «Мои программы» — хранилище переполнено или недоступно.', 'err');
    }
  };

  const handleAddToMyTraining = () => {
    if (!selected) return;
    if (!onAddToMyTraining) {
      showBanner('⚠ Добавление в «Мою тренировку» недоступно.', 'err');
      return;
    }
    try {
      const allExercises = collectProgramExercises(selected);
      const exercises = dedupeExercises(allExercises);
      if (exercises.length === 0) {
        showBanner('⚠ В программе нет упражнений для добавления.', 'err');
        return;
      }
      onAddToMyTraining(exercises);
      showBanner(
        `✅ Добавлено в «Моя тренировка»: ${exercises.length} уникальных упражнений (всего ${allExercises.length} записей по неделям).`,
        'ok',
      );
    } catch (e) {
      showBanner('❌ Не удалось добавить в «Мою тренировку»: ' + (e instanceof Error ? e.message : String(e)), 'err');
    }
  };

  const detailWeekData = selected ? selected.weeks[detailWeek - 1] : undefined;
  const dayMap: Record<number, ProgramDay> = {};
  if (detailWeekData) {
    detailWeekData.days.forEach((d) => {
      dayMap[d.day] = d;
    });
  }

  return (
    <div className="train-programs lib-programs">
      <input
        type="search"
        className="lib-search"
        placeholder="🔍 Поиск программ по названию, автору, цели..."
        aria-label="Поиск программ"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      <button
        type="button"
        className="lib-filter-toggle"
        aria-expanded={showFilters}
        aria-label={showFilters ? 'Скрыть фильтры' : 'Показать фильтры'}
        onClick={() => setShowFilters((v) => !v)}
      >
        <span>
          {showFilters ? '▾' : '▸'} 🎛 Фильтры
          {activeFilters > 0 ? ` · ${activeFilters} акт.` : ''}
        </span>
        <span>{programs.length} программ</span>
      </button>

      <div className="lib-filters" style={{ display: showFilters ? 'flex' : 'none' }}>
        <div>
          <div className="lib-filter-label">Цель</div>
          <div className="lib-chips">
            {GOAL_FILTER_OPTIONS.map((g) => {
              const active = goalFilter === g.value;
              return (
                <button
                  key={g.value}
                  type="button"
                  className="lib-chip"
                  data-active={active}
                  aria-pressed={active}
                  onClick={() => {
                    setGoalFilter(g.value);
                    setSelectedId(null);
                  }}
                >
                  {g.label}
                </button>
              );
            })}
          </div>
        </div>
        <div>
          <div className="lib-filter-label">Уровень</div>
          <div className="lib-chips">
            {LEVEL_FILTER_OPTIONS.map((l) => {
              const active = levelFilter === l.value;
              return (
                <button
                  key={l.value}
                  type="button"
                  className="lib-chip"
                  data-active={active}
                  aria-pressed={active}
                  onClick={() => {
                    setLevelFilter(l.value);
                    setSelectedId(null);
                  }}
                >
                  {l.label}
                </button>
              );
            })}
          </div>
        </div>
        <div className="lib-chips">
          <button
            type="button"
            className="lib-chip"
            data-active={favOnly}
            aria-pressed={favOnly}
            onClick={() => {
              setFavOnly((v) => !v);
              setSelectedId(null);
            }}
          >
            ⭐ Избранное ({favCount})
          </button>
          {hasAnyFilter && (
            <button type="button" className="lib-btn lib-btn-ghost lib-btn-sm" onClick={resetAll}>
              ✕ Сбросить фильтры
            </button>
          )}
        </div>
      </div>

      {banner && (
        <div className={`lib-banner ${banner.kind === 'err' ? 'lib-banner-err' : 'lib-banner-ok'}`} role="status">
          {banner.text}
        </div>
      )}

      {!selected && programs.length > 0 && (
        <div className="lib-grid">
          {programs.map((p) => {
            const isFav = favSet.has(p.id);
            return (
              <div
                key={p.id}
                className="lib-card"
                role="button"
                tabIndex={0}
                onClick={() => setSelectedId(p.id)}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
                    e.preventDefault();
                    setSelectedId(p.id);
                  }
                }}
              >
                <div className="lib-card-head">
                  <div className="lib-card-title">{p.name}</div>
                  <button
                    type="button"
                    className="lib-fav-btn"
                    data-fav={isFav}
                    aria-label={isFav ? `Убрать из избранного ${p.name}` : `В избранное ${p.name}`}
                    aria-pressed={isFav}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFav(p);
                    }}
                  >
                    {isFav ? '★' : '☆'}
                  </button>
                </div>
                <div className="lib-card-desc">{p.description}</div>
                <div className="lib-card-meta">
                  <span className="lib-badge lib-badge-accent">{PROGRAM_GOAL_MAP[p.goal] || p.goal}</span>
                  <span className="lib-badge">{PROGRAM_LEVEL_MAP[p.level] || p.level}</span>
                  <span>{p.daysPerWeek} дн/нед</span>
                  <span>{p.durationWeeks} нед</span>
                </div>
                <div className="lib-card-meta">
                  <span>
                    Автор: <b>{p.author}</b>
                  </span>
                  <span>
                    Тип: <b>{p.type}</b>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!selected && programs.length === 0 && (
        <div className="lib-empty">
          <div className="lib-empty-icon" aria-hidden="true">
            🔎
          </div>
          <div className="lib-empty-title">Ничего не найдено</div>
          <div>
            {favOnly && favCount === 0
              ? 'Включён фильтр «⭐ Избранное», а избранных программ пока нет — нажмите ☆ на карточке программы.'
              : 'По выбранным фильтрам и поиску программ не найдено — ослабьте условия или сбросьте фильтры.'}
          </div>
          <button type="button" className="lib-btn lib-btn-sm" onClick={resetAll}>
            Показать всё ({allPrograms.length})
          </button>
        </div>
      )}

      {selected && (
        <div className="lib-detail">
          <button type="button" className="lib-back" onClick={() => setSelectedId(null)}>
            ← К списку
          </button>

          <div className="lib-detail-card">
            <h3 className="lib-title">{selected.name}</h3>
            <div className="lib-method-row">{selected.description}</div>

            <div className="lib-stats">
              <div className="lib-stat">
                <div className="lib-stat-label">Уровень</div>
                <div className="lib-stat-value">{PROGRAM_LEVEL_MAP[selected.level] || selected.level}</div>
              </div>
              <div className="lib-stat">
                <div className="lib-stat-label">Цель</div>
                <div className="lib-stat-value">{PROGRAM_GOAL_MAP[selected.goal] || selected.goal}</div>
              </div>
              <div className="lib-stat">
                <div className="lib-stat-label">Дней/нед</div>
                <div className="lib-stat-value">
                  {selected.daysPerWeek} ({selected.durationWeeks} нед)
                </div>
              </div>
            </div>

            <div className="lib-method-row">
              <b>Снаряжение:</b> {selected.equipmentNeeded.map((e) => PROGRAM_EQUIP_MAP[e] || e).join(', ') || '—'}
            </div>
            <div className="lib-method-row">
              <b>Прогрессия:</b> {selected.progressionModel}
            </div>
            <div className="lib-method-row">
              <b>Разгрузка:</b> {selected.deloadProtocol}
            </div>

            {selected.warnings.length > 0 && (
              <div className="lib-warn">
                {selected.warnings.map((w, i) => (
                  <div key={i}>⚠ {w}</div>
                ))}
              </div>
            )}

            <div className="lib-result">
              <b>Ожидаемый результат:</b> {selected.expectedResults}
            </div>

            <button type="button" className="lib-act" onClick={handleLoadProgram}>
              📋 Загрузить программу
            </button>
            {onLoadToConstructor && (
              <button type="button" className="lib-act lib-act-violet" onClick={handleLoadToConstructor}>
                📥 Загрузить в конструктор (все {selected.weeks.length} нед)
              </button>
            )}
            <button type="button" className="lib-act lib-act-accent-ghost" onClick={handleSaveToMyPrograms}>
              📋 В мои программы
            </button>
            <button type="button" className="lib-act lib-act-violet" onClick={handleAddToMyTraining}>
              ⭐ В мою тренировку
            </button>
            {/* Кнопка "В ББ-авто" — только для BB/hypertrophy программ (не ПЛ!) */}
            {(selected.goal === 'hypertrophy' ||
              selected.goal === 'bodybuilding' ||
              selected.direction === 'bodybuilding' ||
              selected.goal === 'athletic') && (
              <button type="button" className="lib-act lib-act-accent-ghost" onClick={handleSendToBbAuto}>
                📥 В ББ-авто (с PED/делод/техниками)
              </button>
            )}
            {(selected.goal === 'strength' ||
              selected.goal === 'powerlifting' ||
              selected.direction === 'strength') && (
              <div className="lib-warn">⚠ Это силовая программа — используйте ПЛ-авто (Планировщик → ПЛ-авто)</div>
            )}

            <div className="lib-method-title">
              Программа по неделям ({selected.weeks.length} из {selected.durationWeeks} нед
              {selected.weeks.length >= selected.durationWeeks ? ' ✅' : ' ⚠️'})
            </div>
            {selected.weeks.length === 0 ? (
              <div className="lib-method-row">Структура по неделям для этой программы не распознана.</div>
            ) : (
              <>
                <div className="lib-weeks">
                  {selected.weeks.map((w, i) => (
                    <button
                      key={`${w.week}-${i}`}
                      type="button"
                      data-active={detailWeek === i + 1}
                      onClick={() => {
                        setDetailWeek(i + 1);
                        setExpandedDay(null);
                      }}
                    >
                      Нед {w.week}
                      {w.deload ? ' 🟢' : ''}
                    </button>
                  ))}
                </div>

                {detailWeekData && (
                  <div className="lib-weekmeta">
                    <div className="lib-method-row">
                      Фаза: <b>{PHASE_LABELS[detailWeekData.phase] || detailWeekData.phase}</b> | Объём: ×
                      {detailWeekData.volumeMultiplier} | Интенсивность: ×{detailWeekData.intensityMultiplier}
                      {detailWeekData.deload ? ' | 🟢 Разгрузка' : ''}
                    </div>
                    <div className="lib-method-title">📅 Неделя {detailWeekData.week}</div>
                    <div className="lib-days">
                      {DAY_NAMES.map((dn, i) => (
                        <div key={`hdr-${i}`} className="lib-days-head">
                          {dn}
                        </div>
                      ))}
                      {DAY_NAMES.map((_, i) => {
                        const dayNum = i + 1;
                        const day = dayMap[dayNum];
                        const isRest = !day;
                        const isExpanded = expandedDay === dayNum;
                        return (
                          <div
                            key={`day-${i}`}
                            className="lib-day-cell"
                            data-rest={isRest}
                            data-active={isExpanded}
                            role={day ? 'button' : undefined}
                            tabIndex={day ? 0 : undefined}
                            aria-label={day ? `${DAY_NAMES[i]}: ${day.focus || day.name}` : `${DAY_NAMES[i]}: отдых`}
                            onClick={() => {
                              if (day) setExpandedDay(isExpanded ? null : dayNum);
                            }}
                            onKeyDown={
                              day
                                ? (e) => {
                                    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
                                      e.preventDefault();
                                      setExpandedDay(isExpanded ? null : dayNum);
                                    }
                                  }
                                : undefined
                            }
                          >
                            {isRest ? (
                              'Отдых'
                            ) : (
                              <>
                                <b>{day.focus || day.name}</b>
                                <span>{day.exercises.length} упр</span>
                                {day.day ? <span>День {day.day}</span> : null}
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {expandedDay !== null &&
                      dayMap[expandedDay] &&
                      (() => {
                        const day = dayMap[expandedDay];
                        return (
                          <div className="lib-daydetail">
                            <div className="lib-card-head">
                              <div className="lib-method-title">
                                {DAY_NAMES[expandedDay - 1]} — День {day.day}: {day.name}
                              </div>
                              <button
                                type="button"
                                className="lib-btn lib-btn-ghost lib-btn-sm"
                                aria-label="Скрыть день"
                                onClick={() => setExpandedDay(null)}
                              >
                                ✕
                              </button>
                            </div>
                            <div className="lib-method-row">
                              {day.focus} · Разминка: {day.warmup} · Заминка: {day.cooldown}
                            </div>
                            <div className="lib-exhead">
                              <span>Упражнение</span>
                              <span>Подходы</span>
                              <span>RPE</span>
                              <span>RIR</span>
                              <span>Отдых</span>
                            </div>
                            {day.exercises.map((ex, ei) => (
                              <div key={`${ex.name}-${ei}`} className="lib-exrow">
                                <span>
                                  <b>{ex.name}</b>
                                </span>
                                <span>
                                  {ex.sets}×{ex.reps}
                                </span>
                                <span>RPE {ex.rpe}</span>
                                <span>RIR {ex.rir}</span>
                                <span>{ex.restSec}с</span>
                                {ex.notes ? <span style={{ gridColumn: '1 / -1' }}>{ex.notes}</span> : null}
                              </div>
                            ))}
                          </div>
                        );
                      })()}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Запас прокрутки: конец не должен уходить под нижнюю навигацию */}
      <div className="lib-bottom-space" aria-hidden="true" />
    </div>
  );
};
