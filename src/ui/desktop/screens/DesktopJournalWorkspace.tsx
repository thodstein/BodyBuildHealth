/**
 * DesktopJournalWorkspace.tsx — desktop-раскладка экрана «Журнал» (W5-42):
 * список записей атлета слева + инспектор/добавление справа.
 *
 * Нативные панели:
 *  • атлеты (чипы; при большом ростере — селектор), сводка по движку
 *    (`logSummaryFor`, `tonnageInRange`, `bodyweightTrend`, `bestSetFor`),
 *    фильтр kind и виртуализированный список (`useVirtualWindow`, порог 120);
 *  • инспектор выбранной записи (детали + удаление с подтверждением) и форма
 *    добавления с проверками движка `coach-athlete-log.engine`;
 *  • экспорт CSV через `buildCoachLogCsv` + desktop-мост (fallback — браузерное
 *    скачивание для web-превью);
 *  • классический вид (`data-desktop-classic-toggle`) монтирует переданный
 *    `children` (legacy-экран) и доступен в том числе в пустом состоянии.
 *
 * Все строки — RU/EN через `pick(locale, …)`; числа и факты — только из
 * записей журнала, без нормативов и расчётных максимумов.
 */
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import './DesktopJournalWorkspace.css';
import { DesktopScreenShell, type DesktopScreenWrapperProps } from '../DesktopScreenShell';
import { DesktopEmptyState } from '../DesktopEmptyState';
import { DesktopIcon } from '../DesktopIcons';
import { DesktopKpiCard } from '../DesktopKpiCard';
import { useVirtualWindow } from '../virtual-window';
import { pick, useLocale, type Locale } from '../../../data/interactions-labels';
import { localIsoDate, shiftIsoDate } from '../../../core/local-date';
import { desktopSaveTextFile } from '../../../core/desktop-bridge';
import { downloadTextFile } from '../../screens/Calculator/download-export';
import { athleteIdFromSubTab } from '../../screens/ProfileScreen_v2/ToolScreenShell';
import {
  COACH_LOG_MAX,
  addCoachLogEntry,
  bestSetFor,
  bodyweightTrend,
  buildCoachLogCsv,
  entriesForAthlete,
  exercisesForAthlete,
  logSummaryFor,
  readCoachLog,
  removeCoachLogEntry,
  tonnageInRange,
  writeCoachLogChecked,
  type CoachBestSet,
  type CoachLogEntry,
  type CoachLogError,
  type CoachLogInput,
  type CoachLogKind,
  type CoachLogStore,
} from '../../../engines/coach/coach-athlete-log.engine';
import { readCoachState, type CoachAthlete } from '../../../engines/coach/coach-mode.engine';

export type DesktopJournalWorkspaceProps = DesktopScreenWrapperProps;

type KindFilter = 'all' | CoachLogKind;
type FormErrorCode = Exclude<CoachLogError, null> | 'storage' | 'save';
type ToolbarErrorCode = 'export';
type ErrorCode = FormErrorCode | ToolbarErrorCode;
type NoticeCode = 'added' | 'deleted' | 'exported';

const ROW_HEIGHT = 64;
const VIRTUAL_THRESHOLD = 120;
const ATHLETE_CHIP_LIMIT = 10;
const EXPORT_MIME = 'text/csv;charset=utf-8';
const FILTER_ORDER: readonly KindFilter[] = ['all', 'lift', 'bodyweight'];

const ERROR_MESSAGES: Record<ErrorCode, { ru: string; en: string }> = {
  athlete: {
    ru: 'Выберите атлета — запись без атлета бессмысленна.',
    en: 'Select an athlete — an entry without an athlete makes no sense.',
  },
  date: { ru: 'Некорректная дата.', en: 'Invalid date.' },
  exercise: { ru: 'Укажите упражнение.', en: 'Enter an exercise.' },
  sets: { ru: 'Подходов должно быть от 1 до 50.', en: 'Sets must be between 1 and 50.' },
  reps: { ru: 'Повторов должно быть от 1 до 100.', en: 'Reps must be between 1 and 100.' },
  weight: {
    ru: 'Вес должен быть в пределах 0.5…600 кг (для подхода без веса оставьте поле пустым).',
    en: 'Weight must be between 0.5 and 600 kg (leave empty for a bodyweight set).',
  },
  rpe: { ru: 'RPE должен быть от 1 до 10 (шаг 0.5).', en: 'RPE must be between 1 and 10 (step 0.5).' },
  limit: {
    ru: `Лимит ${COACH_LOG_MAX} записей. Удалите старые — журнал не стирает их сам.`,
    en: `Limit ${COACH_LOG_MAX} entries. Delete old ones — the log does not erase them automatically.`,
  },
  storage: {
    ru: 'Не хватило места в хранилище — изменение не сохранено. Освободите место и повторите.',
    en: 'Not enough storage — the change was not saved. Free up space and try again.',
  },
  export: {
    ru: 'Не удалось сохранить CSV журнала — попробуйте ещё раз.',
    en: 'Could not save the log CSV — try again.',
  },
  save: { ru: 'Не удалось сохранить запись.', en: 'Could not save the entry.' },
};

const NOTICE_MESSAGES: Record<NoticeCode, { ru: string; en: string }> = {
  added: { ru: 'Запись добавлена.', en: 'Entry added.' },
  deleted: { ru: 'Запись удалена.', en: 'Entry deleted.' },
  exported: { ru: 'Журнал экспортирован в CSV.', en: 'Log exported to CSV.' },
};

const message = (locale: Locale, entry: { ru: string; en: string }): string => pick(locale, entry.ru, entry.en);

const getStorage = (): Storage | null => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
};

const initialAthleteId = (athletes: readonly CoachAthlete[], subTab?: string): string => {
  const wanted = athleteIdFromSubTab(subTab);
  if (wanted && athletes.some((athlete) => athlete.id === wanted)) return wanted;
  return athletes[0]?.id ?? '';
};

const formatNumber = (value: number, locale: Locale): string =>
  value.toLocaleString(locale === 'en' ? 'en-US' : 'ru-RU', { maximumFractionDigits: 1 });

const formatKg = (value: number, locale: Locale): string =>
  `${formatNumber(value, locale)} ${pick(locale, 'кг', 'kg')}`;

const formatDate = (iso: string, locale: Locale): string => {
  const [year, month, day] = iso.split('-');
  if (!year || !month || !day) return iso;
  return locale === 'en' ? `${month}/${day}/${year.slice(2)}` : `${day}.${month}.${year.slice(2)}`;
};

const entryMeta = (entry: CoachLogEntry, locale: Locale): string => {
  if (entry.kind === 'bodyweight') {
    return entry.weightKg !== null ? formatKg(entry.weightKg, locale) : '—';
  }
  const parts = [`${entry.sets}×${entry.reps}`];
  if (entry.weightKg !== null) parts.push(formatKg(entry.weightKg, locale));
  if (entry.rpe !== null) parts.push(`RPE ${entry.rpe}`);
  return parts.join(' · ');
};

export const DesktopJournalWorkspace: React.FC<DesktopScreenWrapperProps> = ({
  children,
  onBackHub,
  actions,
  subTab,
  onOpenRoute,
}) => {
  const locale = useLocale();
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '') || 'd-journal';
  const [classic, setClassic] = useState(false);
  const [athletes, setAthletes] = useState<CoachAthlete[]>(() => readCoachState(getStorage()).athletes);
  const [store, setStore] = useState<CoachLogStore>(() => readCoachLog(getStorage()));
  const [athleteId, setAthleteId] = useState<string>(() => initialAthleteId(athletes, subTab));
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState(false);
  const [formKind, setFormKind] = useState<CoachLogKind>('lift');
  const [date, setDate] = useState<string>(() => localIsoDate());
  const [exercise, setExercise] = useState('');
  const [sets, setSets] = useState('3');
  const [reps, setReps] = useState('5');
  const [weight, setWeight] = useState('');
  const [rpe, setRpe] = useState('');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<FormErrorCode | null>(null);
  const [toolbarError, setToolbarError] = useState<ToolbarErrorCode | null>(null);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [notice, setNotice] = useState<NoticeCode | null>(null);
  const pendingFocusRef = useRef<string | null>(null);
  const filterRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // Чужие изменения (Режим тренера, другая вкладка/окно, легаси-экран в
  // классическом виде) подтягиваем без перезаписи черновика формы.
  const refreshFromStorage = useCallback(() => {
    const storage = getStorage();
    setAthletes(readCoachState(storage).athletes);
    const next = readCoachLog(storage);
    setStore((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
  }, []);

  useEffect(() => {
    const refresh = refreshFromStorage;
    const onVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') refresh();
    };
    if (typeof window === 'undefined') return;
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', refresh);
    window.addEventListener('he-coach-mode', refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', refresh);
      window.removeEventListener('he-coach-mode', refresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refreshFromStorage]);

  const resetDraft = () => {
    setFormKind('lift');
    setDate(localIsoDate());
    setExercise('');
    setSets('3');
    setReps('5');
    setWeight('');
    setRpe('');
    setNote('');
  };

  // Удалённого/несуществующего атлета не оставляем выбранным «в никуда».
  useEffect(() => {
    if (athletes.length === 0) {
      if (athleteId) {
        setAthleteId('');
        resetDraft();
      }
      if (selectedId) setSelectedId(null);
      return;
    }
    if (!athletes.some((athlete) => athlete.id === athleteId)) {
      setAthleteId(initialAthleteId(athletes, subTab));
      setSelectedId(null);
      setConfirmDeleteId(null);
      setDeleteError(false);
      setFormError(null);
      setNotice(null);
      resetDraft();
    }
  }, [athletes, athleteId, subTab, selectedId]);

  const today = localIsoDate();
  const athlete = athletes.find((item) => item.id === athleteId) ?? athletes[0] ?? null;
  const activeAthleteId = athlete?.id ?? '';

  const entries = useMemo(
    () => (activeAthleteId ? entriesForAthlete(store, activeAthleteId) : []),
    [store, activeAthleteId],
  );
  const exercises = useMemo(
    () => (activeAthleteId ? exercisesForAthlete(store, activeAthleteId) : []),
    [store, activeAthleteId],
  );
  const summary = useMemo(
    () => (activeAthleteId ? logSummaryFor(store, activeAthleteId, today) : null),
    [store, activeAthleteId, today],
  );
  const tonnage30 = useMemo(
    () => (activeAthleteId ? tonnageInRange(store, activeAthleteId, shiftIsoDate(today, -30), today) : 0),
    [store, activeAthleteId, today],
  );
  const trend = useMemo(
    () => (activeAthleteId ? bodyweightTrend(store, activeAthleteId, today, 30) : null),
    [store, activeAthleteId, today],
  );

  const filteredEntries = useMemo(
    () => (kindFilter === 'all' ? entries : entries.filter((entry) => entry.kind === kindFilter)),
    [entries, kindFilter],
  );
  const selectedEntry = useMemo(
    () => (selectedId ? (entries.find((entry) => entry.id === selectedId) ?? null) : null),
    [entries, selectedId],
  );

  const bestInfo = useMemo((): { exercise: string; best: CoachBestSet | null } => {
    if (!activeAthleteId) return { exercise: '', best: null };
    let targetExercise = '';
    if (selectedEntry && selectedEntry.kind === 'lift' && selectedEntry.weightKg !== null) {
      targetExercise = selectedEntry.exercise;
    }
    if (!targetExercise) {
      const recentWeighted = entries.find((entry) => entry.kind === 'lift' && entry.weightKg !== null);
      if (recentWeighted) targetExercise = recentWeighted.exercise;
    }
    if (!targetExercise) targetExercise = exercises[0] ?? '';
    if (!targetExercise) return { exercise: '', best: null };
    return { exercise: targetExercise, best: bestSetFor(store, activeAthleteId, targetExercise) };
  }, [activeAthleteId, entries, exercises, selectedEntry, store]);

  const virtual = useVirtualWindow({
    count: filteredEntries.length,
    rowHeight: ROW_HEIGHT,
    threshold: VIRTUAL_THRESHOLD,
  });
  const visibleEntries = filteredEntries.slice(virtual.range.start, virtual.range.end);

  // Выбранная запись могла скрыться фильтром или исчезнуть после внешнего
  // обновления — снимаем выбор, чтобы инспектор не показывал призрак.
  useEffect(() => {
    if (!selectedId) return;
    if (!filteredEntries.some((entry) => entry.id === selectedId)) {
      setSelectedId(null);
      setConfirmDeleteId(null);
      setDeleteError(false);
    }
  }, [filteredEntries, selectedId]);

  // Фокус после клавиатурного перемещения по listbox (в т.ч. за пределами окна
  // виртуализации, когда строка уже догружена прокруткой).
  useEffect(() => {
    const targetId = pendingFocusRef.current;
    if (!targetId) return;
    const root = virtual.scrollRef.current;
    if (!root) return;
    const nodes = Array.from(root.querySelectorAll<HTMLButtonElement>('[role="option"]'));
    const target = nodes.find((node) => node.dataset.entryId === targetId);
    if (target) {
      pendingFocusRef.current = null;
      target.focus();
    }
  });

  const chooseAthlete = (nextId: string) => {
    if (!nextId || nextId === activeAthleteId) return;
    setAthleteId(nextId);
    setKindFilter('all');
    setSelectedId(null);
    setConfirmDeleteId(null);
    setDeleteError(false);
    setFormError(null);
    setToolbarError(null);
    setNotice(null);
    resetDraft();
  };

  const changeFilter = (next: KindFilter) => {
    if (next === kindFilter) return;
    setKindFilter(next);
    setConfirmDeleteId(null);
    setDeleteError(false);
  };

  const selectEntry = (id: string) => {
    if (id === selectedId) return;
    setSelectedId(id);
    setConfirmDeleteId(null);
    setDeleteError(false);
    setNotice(null);
  };

  const moveSelection = (index: number) => {
    const next = filteredEntries[index];
    if (!next) return;
    setSelectedId(next.id);
    setConfirmDeleteId(null);
    setDeleteError(false);
    setNotice(null);
    const el = virtual.scrollRef.current;
    if (el) {
      const top = index * ROW_HEIGHT;
      const bottom = top + ROW_HEIGHT;
      const viewHeight = el.clientHeight > 0 ? el.clientHeight : 600;
      let nextTop = el.scrollTop || 0;
      if (top < nextTop) nextTop = top;
      else if (bottom > nextTop + viewHeight) nextTop = bottom - viewHeight;
      if (nextTop !== el.scrollTop) {
        el.scrollTop = nextTop;
        virtual.onScroll({ currentTarget: el });
      }
    }
    pendingFocusRef.current = next.id;
  };

  const handleListKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (filteredEntries.length === 0) return;
    const key = event.key;
    const target = event.target as HTMLElement | null;
    const targetId = target && typeof target.getAttribute === 'function' ? target.getAttribute('data-entry-id') : null;
    const anchorId = targetId ?? selectedId;
    const currentIndex = anchorId ? filteredEntries.findIndex((entry) => entry.id === anchorId) : -1;

    if (key === 'Enter' || key === ' ' || key === 'Spacebar') {
      event.preventDefault();
      const chosen = targetId ?? selectedId ?? filteredEntries[0]?.id;
      if (chosen) selectEntry(chosen);
      return;
    }

    let nextIndex: number | null = null;
    if (key === 'ArrowDown') nextIndex = currentIndex < 0 ? 0 : Math.min(filteredEntries.length - 1, currentIndex + 1);
    else if (key === 'ArrowUp')
      nextIndex = currentIndex < 0 ? filteredEntries.length - 1 : Math.max(0, currentIndex - 1);
    else if (key === 'Home') nextIndex = 0;
    else if (key === 'End') nextIndex = filteredEntries.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    moveSelection(nextIndex);
  };

  const handleFilterKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const key = event.key;
    if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'Home' && key !== 'End') return;
    event.preventDefault();
    let nextIndex = index;
    if (key === 'ArrowLeft') nextIndex = (index - 1 + FILTER_ORDER.length) % FILTER_ORDER.length;
    else if (key === 'ArrowRight') nextIndex = (index + 1) % FILTER_ORDER.length;
    else if (key === 'Home') nextIndex = 0;
    else nextIndex = FILTER_ORDER.length - 1;
    changeFilter(FILTER_ORDER[nextIndex]);
    filterRefs.current[nextIndex]?.focus();
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeAthleteId) {
      setFormError('athlete');
      return;
    }
    setNotice(null);
    const input: CoachLogInput =
      formKind === 'bodyweight'
        ? { athleteId: activeAthleteId, kind: 'bodyweight', date, weightKg: weight, note }
        : {
            athleteId: activeAthleteId,
            kind: 'lift',
            date,
            exercise,
            sets,
            reps,
            weightKg: weight,
            rpe,
            note,
          };
    // Read-modify-write над свежим стором: легаси-экран классического вида
    // пишет в тот же ключ напрямую, и снимок из React мог устареть.
    const storage = getStorage();
    const fresh = readCoachLog(storage);
    const result = addCoachLogEntry(fresh, input);
    if (result.error || !result.entry) {
      setFormError(result.error ?? 'save');
      return;
    }
    const created = result.entry;
    if (!writeCoachLogChecked(storage, result.store)) {
      setFormError('storage');
      return;
    }
    setStore(result.store);
    setFormError(null);
    setSelectedId(created.id);
    setConfirmDeleteId(null);
    setDeleteError(false);
    setNotice('added');
    setKindFilter((prev) => (prev === 'all' || prev === created.kind ? prev : 'all'));
    setWeight('');
    setRpe('');
    setNote('');
  };

  const handleDelete = () => {
    const target = selectedEntry;
    if (!target) return;
    const storage = getStorage();
    const fresh = readCoachLog(storage);
    const next = removeCoachLogEntry(fresh, target.id);
    if (next === fresh) {
      // Записи уже нет в свежем сторе — синхронизируем состояние и снимаем выбор.
      setStore((prev) => (JSON.stringify(prev) === JSON.stringify(fresh) ? prev : fresh));
      setSelectedId(null);
      setConfirmDeleteId(null);
      setDeleteError(false);
      return;
    }
    if (!writeCoachLogChecked(storage, next)) {
      setDeleteError(true);
      return;
    }
    setStore(next);
    setSelectedId((prev) => (prev && next.items.some((entry) => entry.id === prev) ? prev : null));
    setConfirmDeleteId(null);
    setDeleteError(false);
    setFormError(null);
    setNotice('deleted');
  };

  const toggleClassic = () => {
    if (!classic) {
      setClassic(true);
      return;
    }
    // Легаси-экран пишет в he_coach_athlete_log/he_coach_mode напрямую, без
    // событий: перед возвратом в нативный вид перечитываем свежие данные.
    refreshFromStorage();
    setClassic(false);
  };

  const handleExport = async () => {
    if (!activeAthleteId || exportingCsv || entries.length === 0) return;
    setExportingCsv(true);
    setToolbarError(null);
    setNotice(null);
    const filename = `coach-log-${localIsoDate()}.csv`;
    try {
      const csv = buildCoachLogCsv(store, activeAthleteId, athlete?.name ?? '');
      const res = await desktopSaveTextFile(filename, csv);
      if (res?.saved) {
        setNotice('exported');
        return;
      }
      if (res?.canceled) return;
      if (res?.error === 'desktop-bridge-unavailable') {
        // Мост недоступен — честный web-фолбэк (Blob + <a download>), без
        // повторного ухода в desktop-ветку downloadTextFile.
        const ok = downloadTextFile(filename, csv, EXPORT_MIME, { forceBlob: true });
        if (ok) setNotice('exported');
        else setToolbarError('export');
        return;
      }
      setToolbarError('export');
    } catch {
      setToolbarError('export');
    } finally {
      setExportingCsv(false);
    }
  };

  const classicToggle = (
    <button
      type="button"
      className="d-btn d-btn-ghost d-journal-classic-btn"
      data-desktop-classic-toggle="true"
      aria-pressed={classic}
      onClick={toggleClassic}
    >
      {classic ? pick(locale, 'Вернуть desktop-вид', 'Desktop view') : pick(locale, 'Классический вид', 'Classic view')}
    </button>
  );

  if (classic) {
    return (
      <DesktopScreenShell section="journal" titleRu="Журнал" titleEn="Journal" onBackHub={onBackHub} actions={actions}>
        <div className="d-journal d-journal--classic" data-journal="classic">
          <div className="d-journal-classic-bar">{classicToggle}</div>
          <div className="d-journal-classic-body" data-journal="classic-body">
            {children}
          </div>
        </div>
      </DesktopScreenShell>
    );
  }

  if (athletes.length === 0 || !athlete) {
    return (
      <DesktopScreenShell section="journal" titleRu="Журнал" titleEn="Journal" onBackHub={onBackHub} actions={actions}>
        <div className="d-journal d-journal--empty" data-journal="no-athletes">
          <div className="d-journal-empty-top">{classicToggle}</div>
          <div className="d-journal-empty-card">
            <DesktopEmptyState
              icon={<DesktopIcon name="journal" size={24} />}
              title={pick(locale, 'Атлеты не найдены', 'No athletes found')}
              description={pick(
                locale,
                'В режиме тренера пока нет атлетов. Добавьте карточку в «Режим тренера» — журнал ведётся по атлетам, а не «в воздух».',
                'No athletes in Coach mode yet. Add a card in “Coach mode” — the log is kept per athlete, not in the void.',
              )}
              action={
                <button
                  type="button"
                  className="d-btn d-btn-primary d-journal-open-coach"
                  data-journal="open-coach"
                  onClick={() => onOpenRoute?.({ tab: 'coach', subTab: null })}
                >
                  {pick(locale, 'Открыть Режим тренера', 'Open Coach mode')}
                </button>
              }
            />
          </div>
        </div>
      </DesktopScreenShell>
    );
  }

  const errorLabelId = `${uid}-form-error`;
  const filterOptions: Array<{ id: KindFilter; label: string; count: number }> = [
    { id: 'all', label: pick(locale, 'Все', 'All'), count: summary?.entries ?? 0 },
    { id: 'lift', label: pick(locale, 'Силовые', 'Lifts'), count: summary?.lifts ?? 0 },
    { id: 'bodyweight', label: pick(locale, 'Вес тела', 'Bodyweight'), count: summary?.bodyweights ?? 0 },
  ];
  const selectedInWindow = visibleEntries.some((entry) => entry.id === selectedId);
  const firstVisibleId = visibleEntries[0]?.id;
  const describedBy = formError ? errorLabelId : undefined;

  return (
    <DesktopScreenShell section="journal" titleRu="Журнал" titleEn="Journal" onBackHub={onBackHub} actions={actions}>
      <div className="d-journal" data-journal="root">
        <div className="d-journal-main">
          <section className="d-journal-toolbar" aria-label={pick(locale, 'Журнал атлета', 'Athlete log')}>
            <div className="d-journal-toolbar-row">
              <div className="d-journal-athletes-wrap">
                <span className="d-journal-label" id={`${uid}-athletes-label`}>
                  {pick(locale, 'Атлет', 'Athlete')}
                </span>
                {athletes.length <= ATHLETE_CHIP_LIMIT ? (
                  <div
                    className="d-journal-athletes"
                    role="group"
                    aria-labelledby={`${uid}-athletes-label`}
                    data-journal="athletes"
                  >
                    {athletes.map((item) => {
                      const active = item.id === activeAthleteId;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className="d-journal-chip"
                          data-journal-athlete={item.id}
                          aria-pressed={active}
                          title={item.name}
                          onClick={() => chooseAthlete(item.id)}
                        >
                          {item.name}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <select
                    className="d-journal-select"
                    aria-labelledby={`${uid}-athletes-label`}
                    value={activeAthleteId}
                    data-journal="athlete-select"
                    onChange={(event) => chooseAthlete(event.target.value)}
                  >
                    {athletes.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="d-journal-actions">
                <button
                  type="button"
                  className="d-btn d-journal-export-btn"
                  data-journal="export-csv"
                  onClick={() => void handleExport()}
                  disabled={entries.length === 0 || exportingCsv}
                  aria-disabled={entries.length === 0 || exportingCsv}
                  title={pick(
                    locale,
                    'Скачать все записи журнала выбранного атлета в CSV',
                    'Download all log entries of the selected athlete as CSV',
                  )}
                >
                  {exportingCsv ? pick(locale, 'Сохраняю…', 'Saving…') : pick(locale, 'Экспорт CSV', 'Export CSV')}
                </button>
                {classicToggle}
              </div>
            </div>
            {toolbarError ? (
              <div className="d-journal-alert" role="alert" data-journal="export-error">
                {message(locale, ERROR_MESSAGES[toolbarError])}
              </div>
            ) : null}
          </section>

          <div className="d-journal-stats" data-journal="summary">
            <DesktopKpiCard
              id="entries"
              label={pick(locale, 'Записей', 'Entries')}
              value={summary?.entries ?? 0}
              sub={
                summary
                  ? pick(
                      locale,
                      `силовые: ${summary.lifts} · вес тела: ${summary.bodyweights}${
                        summary.lastDate ? ` · последняя ${formatDate(summary.lastDate, locale)}` : ''
                      }`,
                      `lifts: ${summary.lifts} · bodyweight: ${summary.bodyweights}${
                        summary.lastDate ? ` · last ${formatDate(summary.lastDate, locale)}` : ''
                      }`,
                    )
                  : ''
              }
            />
            <DesktopKpiCard
              id="tonnage"
              label={pick(locale, 'Тоннаж 30 дн.', 'Tonnage 30 d')}
              value={tonnage30 > 0 ? formatNumber(tonnage30, locale) : '—'}
              unit={tonnage30 > 0 ? pick(locale, 'кг', 'kg') : undefined}
              sub={pick(locale, 'за 30 дней · Σ подходы × повторы × вес', 'over 30 days · Σ sets × reps × weight')}
            />
            <DesktopKpiCard
              id="weight"
              label={pick(locale, 'Вес тела', 'Bodyweight')}
              value={
                trend && trend.to.weightKg !== null
                  ? formatNumber(trend.to.weightKg, locale)
                  : pick(locale, 'мало данных', 'not enough data')
              }
              unit={trend && trend.to.weightKg !== null ? pick(locale, 'кг', 'kg') : undefined}
              sub={
                trend
                  ? pick(
                      locale,
                      `${trend.deltaKg > 0 ? '+' : ''}${formatNumber(trend.deltaKg, locale)} кг за 30 дн. · ${formatDate(
                        trend.to.date,
                        locale,
                      )}`,
                      `${trend.deltaKg > 0 ? '+' : ''}${formatNumber(trend.deltaKg, locale)} kg over 30 days · ${formatDate(
                        trend.to.date,
                        locale,
                      )}`,
                    )
                  : pick(locale, 'нужно ≥ 2 записей веса тела за 30 дн.', 'needs ≥ 2 bodyweight entries in 30 days')
              }
            />
            <DesktopKpiCard
              id="best"
              label={pick(locale, 'Лучший подход', 'Best set')}
              value={bestInfo.best ? formatNumber(bestInfo.best.weightKg, locale) : '—'}
              unit={bestInfo.best ? pick(locale, 'кг', 'kg') : undefined}
              sub={
                bestInfo.best
                  ? pick(
                      locale,
                      `${bestInfo.exercise} × ${bestInfo.best.entry.reps} · ${formatDate(
                        bestInfo.best.entry.date,
                        locale,
                      )} · максимум среди записей, не расчётный максимум`,
                      `${bestInfo.exercise} × ${bestInfo.best.entry.reps} · ${formatDate(
                        bestInfo.best.entry.date,
                        locale,
                      )} · max across entries, not a calculated max`,
                    )
                  : bestInfo.exercise
                    ? pick(
                        locale,
                        `${bestInfo.exercise}: нет записей с весом`,
                        `${bestInfo.exercise}: no weighted entries`,
                      )
                    : pick(locale, 'добавьте подход с весом', 'add a weighted set')
              }
            />
          </div>

          <section className="d-journal-list-card" aria-label={pick(locale, 'Записи журнала', 'Journal entries')}>
            <div className="d-journal-list-head">
              <div className="d-journal-filter" role="tablist" aria-label={pick(locale, 'Тип записей', 'Entry type')}>
                {filterOptions.map((option, index) => {
                  const active = kindFilter === option.id;
                  return (
                    <button
                      key={option.id}
                      ref={(el) => {
                        filterRefs.current[index] = el;
                      }}
                      type="button"
                      role="tab"
                      id={`${uid}-filter-${option.id}`}
                      aria-selected={active}
                      aria-controls={`${uid}-list-panel`}
                      tabIndex={active ? 0 : -1}
                      className="d-journal-filter-tab"
                      data-journal-filter={option.id}
                      onClick={() => changeFilter(option.id)}
                      onKeyDown={(event) => handleFilterKeyDown(event, index)}
                    >
                      <span>{option.label}</span>
                      <span className="d-journal-filter-count" aria-hidden="true">
                        {option.count}
                      </span>
                    </button>
                  );
                })}
              </div>
              <span className="d-journal-list-count" data-journal="list-count">
                {pick(
                  locale,
                  `показано: ${filteredEntries.length} из ${entries.length}`,
                  `showing ${filteredEntries.length} of ${entries.length}`,
                )}
              </span>
            </div>

            <div
              className="d-journal-list-panel"
              id={`${uid}-list-panel`}
              role="tabpanel"
              aria-labelledby={`${uid}-filter-${kindFilter}`}
            >
              {filteredEntries.length === 0 ? (
                entries.length === 0 ? (
                  <div className="d-journal-empty-list" data-journal="empty">
                    <DesktopEmptyState
                      icon={<DesktopIcon name="journal" size={22} />}
                      title={pick(locale, 'Записей пока нет', 'No entries yet')}
                      description={pick(
                        locale,
                        'Записей нет. Первая запись — например, текущий вес тела или рабочий подход.',
                        'No entries. The first entry could be your current body weight or a working set.',
                      )}
                    />
                  </div>
                ) : (
                  <div className="d-journal-empty-list" data-journal="empty-filter">
                    <DesktopEmptyState
                      icon={<DesktopIcon name="journal" size={22} />}
                      title={pick(locale, 'В этой категории записей нет', 'No entries in this category')}
                      description={pick(
                        locale,
                        'Переключите фильтр или добавьте новую запись.',
                        'Switch the filter or add a new entry.',
                      )}
                      action={
                        <button
                          type="button"
                          className="d-btn d-journal-ghost-btn"
                          data-journal="clear-filter"
                          onClick={() => changeFilter('all')}
                        >
                          {pick(locale, 'Показать все', 'Show all')}
                        </button>
                      }
                    />
                  </div>
                )
              ) : (
                <div
                  ref={virtual.scrollRef}
                  className="d-journal-list"
                  role="listbox"
                  aria-label={pick(locale, `Записи журнала · ${athlete.name}`, `Journal entries · ${athlete.name}`)}
                  data-journal="list"
                  data-journal-total={filteredEntries.length}
                  data-journal-virtualized={virtual.active ? 'true' : 'false'}
                  onScroll={(event) => virtual.onScroll({ currentTarget: event.currentTarget })}
                  onKeyDown={handleListKeyDown}
                >
                  {virtual.active && virtual.range.padTop > 0 ? (
                    <div className="d-journal-spacer" aria-hidden="true" style={{ height: virtual.range.padTop }} />
                  ) : null}
                  {visibleEntries.map((entry) => {
                    const selected = entry.id === selectedId;
                    const focusable = selected || (!selectedInWindow && entry.id === firstVisibleId);
                    const title = entry.kind === 'bodyweight' ? pick(locale, 'Вес тела', 'Bodyweight') : entry.exercise;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        role="option"
                        className="d-journal-row"
                        aria-selected={selected}
                        tabIndex={focusable ? 0 : -1}
                        data-journal="entry"
                        data-entry-id={entry.id}
                        data-kind={entry.kind}
                        onClick={() => selectEntry(entry.id)}
                      >
                        <span className="d-journal-row-date">{formatDate(entry.date, locale)}</span>
                        <span className="d-journal-row-body">
                          <span className="d-journal-row-title">{title}</span>
                          <span className="d-journal-row-meta">{entryMeta(entry, locale)}</span>
                        </span>
                        <span className="d-journal-row-chevron" aria-hidden="true">
                          ›
                        </span>
                      </button>
                    );
                  })}
                  {virtual.active && virtual.range.padBottom > 0 ? (
                    <div className="d-journal-spacer" aria-hidden="true" style={{ height: virtual.range.padBottom }} />
                  ) : null}
                </div>
              )}
            </div>

            <p className="d-journal-note">
              {pick(
                locale,
                'Тоннаж = подходы × повторы × вес по вашим записям за 30 дней. Записи без веса в тоннаж не входят. Нормативов, процентов от максимума и прогнозов приложение не считает.',
                'Tonnage = sets × reps × weight from your entries over 30 days. Entries without weight are excluded. The app does not calculate standards, percentages of max, or forecasts.',
              )}
            </p>
          </section>
        </div>

        <aside
          className="d-journal-inspector"
          role="region"
          aria-label={pick(locale, 'Инспектор журнала', 'Journal inspector')}
          data-journal="inspector"
          data-journal-selected={selectedEntry?.id ?? ''}
        >
          {notice ? (
            <div className="d-journal-status" role="status" data-journal="status">
              {message(locale, NOTICE_MESSAGES[notice])}
            </div>
          ) : null}

          {selectedEntry ? (
            <section className="d-journal-detail" data-journal="details" aria-labelledby={`${uid}-detail-title`}>
              <div className="d-journal-detail-head">
                <span className="d-journal-eyebrow">{pick(locale, 'Запись', 'Entry')}</span>
                <span className="d-journal-kind-badge" data-kind={selectedEntry.kind}>
                  {selectedEntry.kind === 'bodyweight'
                    ? pick(locale, 'Вес тела', 'Bodyweight')
                    : pick(locale, 'Подход', 'Set')}
                </span>
              </div>
              <h2 className="d-journal-detail-title" id={`${uid}-detail-title`}>
                {selectedEntry.kind === 'bodyweight' ? pick(locale, 'Вес тела', 'Bodyweight') : selectedEntry.exercise}
              </h2>
              <dl className="d-journal-facts">
                <div className="d-journal-fact">
                  <dt>{pick(locale, 'Дата', 'Date')}</dt>
                  <dd>{formatDate(selectedEntry.date, locale)}</dd>
                </div>
                {selectedEntry.kind === 'lift' ? (
                  <>
                    <div className="d-journal-fact">
                      <dt>{pick(locale, 'Подходы × повторы', 'Sets × reps')}</dt>
                      <dd>
                        {selectedEntry.sets}×{selectedEntry.reps}
                      </dd>
                    </div>
                    <div className="d-journal-fact">
                      <dt>{pick(locale, 'Вес', 'Weight')}</dt>
                      <dd>
                        {selectedEntry.weightKg !== null
                          ? formatKg(selectedEntry.weightKg, locale)
                          : pick(locale, 'без веса', 'no weight')}
                      </dd>
                    </div>
                    <div className="d-journal-fact">
                      <dt>RPE</dt>
                      <dd>{selectedEntry.rpe !== null ? String(selectedEntry.rpe) : '—'}</dd>
                    </div>
                  </>
                ) : (
                  <div className="d-journal-fact">
                    <dt>{pick(locale, 'Вес тела', 'Bodyweight')}</dt>
                    <dd>{selectedEntry.weightKg !== null ? formatKg(selectedEntry.weightKg, locale) : '—'}</dd>
                  </div>
                )}
                {selectedEntry.note ? (
                  <div className="d-journal-fact d-journal-fact--note">
                    <dt>{pick(locale, 'Заметка', 'Note')}</dt>
                    <dd>{selectedEntry.note}</dd>
                  </div>
                ) : null}
              </dl>

              {confirmDeleteId === selectedEntry.id ? (
                <div
                  className="d-journal-confirm"
                  role="group"
                  aria-label={pick(locale, 'Подтверждение удаления', 'Delete confirmation')}
                  data-journal="delete-confirm"
                >
                  <p className="d-journal-confirm-text">
                    {pick(
                      locale,
                      'Удалить запись? Она исчезнет из журнала без возможности восстановления.',
                      'Delete this entry? It will be removed from the log permanently.',
                    )}
                  </p>
                  <div className="d-journal-confirm-actions">
                    <button
                      type="button"
                      className="d-btn d-btn-danger"
                      data-journal="confirm-delete"
                      onClick={handleDelete}
                    >
                      {pick(locale, 'Подтвердить удаление', 'Confirm delete')}
                    </button>
                    <button
                      type="button"
                      className="d-btn d-btn-ghost"
                      data-journal="cancel-delete"
                      onClick={() => setConfirmDeleteId(null)}
                    >
                      {pick(locale, 'Отмена', 'Cancel')}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className="d-btn d-btn-danger d-journal-delete-btn"
                  data-journal="delete"
                  onClick={() => {
                    setConfirmDeleteId(selectedEntry.id);
                    setDeleteError(false);
                  }}
                >
                  {pick(locale, 'Удалить запись', 'Delete entry')}
                </button>
              )}
              {deleteError ? (
                <div className="d-journal-alert" role="alert" data-journal="action-error">
                  {message(locale, ERROR_MESSAGES.storage)}
                </div>
              ) : null}
            </section>
          ) : (
            <div className="d-journal-hint" data-journal="select-hint">
              {pick(
                locale,
                'Выберите запись слева или добавьте новую.',
                'Select an entry on the left or add a new one.',
              )}
            </div>
          )}

          <form className="d-journal-form" data-journal="form" noValidate onSubmit={handleSubmit}>
            <h2 className="d-journal-section-title">{pick(locale, 'Новая запись', 'New entry')}</h2>
            <div className="d-journal-kind-row" role="group" aria-label={pick(locale, 'Тип записи', 'Entry kind')}>
              {(['lift', 'bodyweight'] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  className="d-journal-kind-btn"
                  data-journal-kind={kind}
                  aria-pressed={formKind === kind}
                  onClick={() => {
                    setFormKind(kind);
                    setFormError(null);
                  }}
                >
                  {kind === 'lift' ? pick(locale, 'Подход', 'Set') : pick(locale, 'Вес тела', 'Bodyweight')}
                </button>
              ))}
            </div>

            <div className="d-journal-field">
              <label className="d-journal-field-label" htmlFor={`${uid}-date`}>
                {pick(locale, 'Дата', 'Date')}
              </label>
              <input
                id={`${uid}-date`}
                type="date"
                className="d-journal-input"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                data-journal-field="date"
                aria-invalid={formError === 'date' ? true : undefined}
                aria-describedby={describedBy}
              />
            </div>

            {formKind === 'lift' ? (
              <>
                <div className="d-journal-field">
                  <label className="d-journal-field-label" htmlFor={`${uid}-exercise`}>
                    {pick(locale, 'Упражнение', 'Exercise')}
                  </label>
                  <input
                    id={`${uid}-exercise`}
                    className="d-journal-input"
                    value={exercise}
                    onChange={(event) => setExercise(event.target.value)}
                    autoComplete="off"
                    list={`${uid}-exercise-list`}
                    placeholder={pick(locale, 'Присед, жим лёжа, тяга…', 'Squat, bench press, deadlift…')}
                    data-journal-field="exercise"
                    aria-invalid={formError === 'exercise' ? true : undefined}
                    aria-describedby={describedBy}
                  />
                  <datalist id={`${uid}-exercise-list`} data-journal="exercise-list">
                    {exercises.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </div>
                <div className="d-journal-field-grid">
                  <div className="d-journal-field">
                    <label className="d-journal-field-label" htmlFor={`${uid}-sets`}>
                      {pick(locale, 'Подходы', 'Sets')}
                    </label>
                    <input
                      id={`${uid}-sets`}
                      className="d-journal-input"
                      inputMode="numeric"
                      value={sets}
                      onChange={(event) => setSets(event.target.value)}
                      data-journal-field="sets"
                      aria-invalid={formError === 'sets' ? true : undefined}
                      aria-describedby={describedBy}
                    />
                  </div>
                  <div className="d-journal-field">
                    <label className="d-journal-field-label" htmlFor={`${uid}-reps`}>
                      {pick(locale, 'Повторы', 'Reps')}
                    </label>
                    <input
                      id={`${uid}-reps`}
                      className="d-journal-input"
                      inputMode="numeric"
                      value={reps}
                      onChange={(event) => setReps(event.target.value)}
                      data-journal-field="reps"
                      aria-invalid={formError === 'reps' ? true : undefined}
                      aria-describedby={describedBy}
                    />
                  </div>
                  <div className="d-journal-field">
                    <label className="d-journal-field-label" htmlFor={`${uid}-weight`}>
                      {pick(locale, 'Вес, кг', 'Weight, kg')}
                    </label>
                    <input
                      id={`${uid}-weight`}
                      className="d-journal-input"
                      inputMode="decimal"
                      value={weight}
                      onChange={(event) => setWeight(event.target.value)}
                      placeholder="—"
                      data-journal-field="weight"
                      aria-invalid={formError === 'weight' ? true : undefined}
                      aria-describedby={describedBy}
                    />
                  </div>
                  <div className="d-journal-field">
                    <label className="d-journal-field-label" htmlFor={`${uid}-rpe`}>
                      RPE (1–10)
                    </label>
                    <input
                      id={`${uid}-rpe`}
                      className="d-journal-input"
                      inputMode="decimal"
                      value={rpe}
                      onChange={(event) => setRpe(event.target.value)}
                      placeholder="—"
                      data-journal-field="rpe"
                      aria-invalid={formError === 'rpe' ? true : undefined}
                      aria-describedby={describedBy}
                    />
                  </div>
                </div>
              </>
            ) : (
              <div className="d-journal-field">
                <label className="d-journal-field-label" htmlFor={`${uid}-weight`}>
                  {pick(locale, 'Вес тела, кг', 'Body weight, kg')}
                </label>
                <input
                  id={`${uid}-weight`}
                  className="d-journal-input"
                  inputMode="decimal"
                  value={weight}
                  onChange={(event) => setWeight(event.target.value)}
                  placeholder="82.5"
                  data-journal-field="weight"
                  aria-invalid={formError === 'weight' ? true : undefined}
                  aria-describedby={describedBy}
                />
              </div>
            )}

            <div className="d-journal-field">
              <label className="d-journal-field-label" htmlFor={`${uid}-note`}>
                {pick(locale, 'Заметка', 'Note')}
              </label>
              <input
                id={`${uid}-note`}
                className="d-journal-input"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder={pick(locale, 'Самочувствие, техника, замечания', 'How you felt, technique, notes')}
                data-journal-field="note"
                aria-describedby={describedBy}
              />
            </div>

            {formError ? (
              <div id={errorLabelId} className="d-journal-alert" role="alert" data-journal="form-error">
                {message(locale, ERROR_MESSAGES[formError])}
              </div>
            ) : null}
            <button type="submit" className="d-btn d-btn-primary d-journal-submit" data-journal="add">
              {pick(locale, '+ Записать', '+ Log')}
            </button>
          </form>
        </aside>
      </div>
    </DesktopScreenShell>
  );
};

export default DesktopJournalWorkspace;
