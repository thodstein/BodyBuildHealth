/**
 * ProfileAthleteLogTab — журнал атлета (записи подходов и веса тела).
 *
 * Зачем: карточка без результатов — просто список имён. Здесь тренер фиксирует
 * «присед 3×5×120, RPE 8» и вес тела по датам.
 *
 * Что показываем и почему только это:
 *  • тоннаж = Σ(подходы × повторы × вес) за 30 дней — чистая арифметика по введённому;
 *  • «лучший подход» = максимальный вес среди записанных (а не «расчётный максимум»);
 *  • вес тела: последний и дельта за 30 дней, и только если записей ≥ 2 (иначе
 *    «мало данных» — выдумывать тренд по одной точке нельзя);
 *  • нормативов, % от ПМ и прогнозов нет: в приложении нет справочника для
 *    произвольных упражнений, а придумывать числа — враньё.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { NativeIcon } from '../../native/NativeIcons';
import { colors, withAlpha } from './ui';
import { formatProfileDate, pick, shareOutcomeText, tr, useLocale, type Locale } from './profile-i18n';
import { localIsoDate } from '../../../core/local-date';
import { readCoachState } from '../../../engines/coach/coach-mode.engine';
import { saveTextFileApk } from '../../../core/apk-share';
import { toastStore } from '../../../core/toast';
import {
  COACH_LOG_MAX,
  addCoachLogEntry,
  allExercisePrs,
  bestSetFor,
  bodyweightTrend,
  buildCoachLogCsv,
  emptyCoachLog,
  entriesForAthlete,
  exerciseProgressSeries,
  exercisesForAthlete,
  logSummaryFor,
  readCoachLog,
  removeCoachLogEntry,
  updateCoachLogEntry,
  writeCoachLogChecked,
  type CoachLogEntry,
  type CoachLogInput,
  type CoachLogStore,
} from '../../../engines/coach/coach-athlete-log.engine';

const VIOLET = '#a78bfa';
/** Сколько записей показываем за раз: «Показать ещё» долистывает остальные. */
const LOG_PAGE_SIZE = 50;
const LOG_STORAGE_FAIL = 'Не хватило места в хранилище — изменение не сохранено. Освободите место и повторите.';

const ls = (): Storage | null => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
};

const inputStyle: React.CSSProperties = {
  minHeight: 48,
  borderRadius: 'var(--ath-radius-sm, 10px)',
  padding: '10px 12px',
  fontSize: 16,
  color: 'var(--text, #f8fafc)',
  background: 'var(--surface-2, #181d26)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  outline: 'none',
  boxSizing: 'border-box',
  width: '100%',
};

const cardStyle: React.CSSProperties = {
  background: 'var(--surface-1, #12161d)',
  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
  borderRadius: 'var(--ath-radius, 14px)',
  boxShadow: 'var(--ath-shadow-card)',
  padding: 14,
};

const btn = (tone: 'primary' | 'ghost' | 'danger'): React.CSSProperties => ({
  minHeight: 44,
  padding: '8px 14px',
  borderRadius: 'var(--ath-radius-sm, 10px)',
  fontSize: 12.5,
  fontWeight: 800,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
  border:
    tone === 'primary'
      ? '1px solid transparent'
      : `1px solid ${tone === 'danger' ? 'rgba(239,68,68,0.45)' : 'var(--border-strong, rgba(255,255,255,0.16))'}`,
  color: tone === 'primary' ? 'var(--accent-contrast, #1b1033)' : tone === 'danger' ? '#fca5a5' : 'var(--text-secondary, rgba(248,250,252,0.82))',
  background:
    tone === 'primary'
      ? 'var(--accent-gradient, linear-gradient(135deg, #a78bfa, #8b5cf6))'
      : tone === 'danger'
        ? 'rgba(239,68,68,0.14)'
        : 'var(--surface-2, #181d26)',
});

const label = (text: string): React.CSSProperties => ({
  display: 'block',
  fontSize: 11.5,
  fontWeight: 700,
  color: colors.textMuted,
  marginBottom: 5,
});

const fmtKg = (n: number, locale: Locale = 'ru'): string =>
  `${n.toLocaleString(locale === 'en' ? 'en-US' : 'ru-RU', { maximumFractionDigits: 1 })}${locale === 'en' ? ' kg' : ' кг'}`;

const fmtDate = (iso: string, locale: Locale = 'ru'): string => {
  if (locale === 'en') {
    return formatProfileDate(iso, 'en', { day: '2-digit', month: '2-digit', year: '2-digit' });
  }
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y.slice(2)}`;
};

const ERROR_TEXT: Record<string, string> = {
  athlete: 'Выберите атлета — запись без атлета бессмысленна.',
  date: 'Некорректная дата.',
  exercise: 'Укажите упражнение.',
  sets: 'Подходов должно быть от 1 до 50.',
  reps: 'Повторов должно быть от 1 до 100.',
  weight: 'Вес должен быть в пределах 0.5…600 кг (для подхода без веса оставьте поле пустым).',
  rpe: 'RPE должен быть от 1 до 10 (шаг 0.5).',
  limit: `Лимит ${COACH_LOG_MAX} записей. Удалите старые — журнал не стирает их сам.`,
};

interface ListboxNav {
  activeIndex: number;
  optionRefs: React.MutableRefObject<Array<HTMLButtonElement | null>>;
  setActive: (index: number) => void;
  select: (index: number) => void;
  onKeyDown: (event: React.KeyboardEvent) => void;
}

/**
 * Клавиатура для кастомного listbox (нативный select в APK-WebView неудобен):
 * стрелки/Home/End двигают активный пункт, Enter/Space выбирают его, Escape и
 * клик/тап снаружи закрывают список, а фокус возвращается на триггер.
 */
function useListboxNav({
  open,
  setOpen,
  optionCount,
  selectedIndex,
  onSelect,
  wrapRef,
  triggerRef,
}: {
  open: boolean;
  setOpen: (open: boolean) => void;
  optionCount: number;
  selectedIndex: number;
  onSelect: (index: number) => void;
  wrapRef: React.RefObject<HTMLDivElement | null>;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
}): ListboxNav {
  const [activeIndex, setActiveIndex] = useState(0);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (!open) return;
    setActiveIndex(selectedIndex >= 0 && selectedIndex < optionCount ? selectedIndex : 0);
  }, [open, selectedIndex, optionCount]);

  useEffect(() => {
    if (!open) return;
    const closeAndFocus = () => {
      setOpen(false);
      triggerRef.current?.focus();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      closeAndFocus();
    };
    const onOutside = (event: Event) => {
      const wrap = wrapRef.current;
      const target = event.target as Node | null;
      if (wrap && target && wrap.contains(target)) return;
      setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onOutside);
    document.addEventListener('click', onOutside);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onOutside);
      document.removeEventListener('click', onOutside);
    };
  }, [open, setOpen, triggerRef, wrapRef]);

  const moveActive = (next: number) => {
    if (optionCount <= 0) return;
    const clamped = Math.max(0, Math.min(optionCount - 1, next));
    setActiveIndex(clamped);
    const el = optionRefs.current[clamped];
    if (el && typeof el.focus === 'function') el.focus();
  };

  const select = (index: number) => {
    if (index < 0 || index >= optionCount) return;
    onSelect(index);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        if (optionCount <= 0) return;
        event.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveActive(activeIndex + 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveActive(activeIndex - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      moveActive(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      moveActive(optionCount - 1);
    } else if (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') {
      event.preventDefault();
      const idx = activeIndex >= 0 && activeIndex < optionCount ? activeIndex : selectedIndex >= 0 ? selectedIndex : 0;
      select(idx);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    }
  };

  return { activeIndex, optionRefs, setActive: setActiveIndex, select, onKeyDown };
}

export const ProfileAthleteLogTab: React.FC<{ initialAthleteId?: string; onOpenCoach?: () => void }> = ({
  initialAthleteId,
  onOpenCoach,
}) => {
  const locale = useLocale();
  const L = (ru: string) => tr(locale, ru);
  const LErr = (msg: string): string => {
    if (locale !== 'en') return msg;
    const lim = /^Лимит (\d+) записей\. Удалите старые — журнал не стирает их сам\.$/.exec(msg);
    return lim
      ? `Limit ${lim[1]} entries. Delete old ones — the log does not erase them automatically.`
      : tr('en', msg);
  };
  const [athletes, setAthletes] = useState(() => readCoachState(ls()).athletes);
  const [store, setStore] = useState<CoachLogStore>(() => readCoachLog(ls()));
  const [athleteId, setAthleteId] = useState<string>(() => {
    if (initialAthleteId && athletes.some((a) => a.id === initialAthleteId)) return initialAthleteId;
    return athletes[0]?.id ?? '';
  });
  const [kind, setKind] = useState<'lift' | 'bodyweight'>('lift');
  const [date, setDate] = useState<string>(localIsoDate());
  const [exercise, setExercise] = useState('');
  const [sets, setSets] = useState('3');
  const [reps, setReps] = useState('5');
  const [weight, setWeight] = useState('');
  const [rpe, setRpe] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  /** id редактируемой записи; null — форма создаёт новую. */
  const [editingId, setEditingId] = useState<string | null>(null);
  /** Раскрытый список атлетов (нативный select в APK-WebView неудобен). */
  const [athleteOpen, setAthleteOpen] = useState(false);
  /** Сколько записей списка показано (пагинация «Показать ещё»). */
  const [visibleCount, setVisibleCount] = useState(LOG_PAGE_SIZE);
  /** Выбранное упражнение для графика прогресса; пусто — первое известное. */
  const [progressExercise, setProgressExercise] = useState('');
  /** Пока файл CSV уходит, второй тап не должен запускать второй экспорт. */
  const [exportingCsv, setExportingCsv] = useState(false);

  // Атлеты и журнал могли измениться в другой вкладке/экране (например, в
  // «Режиме тренера» или после другой записи), пока журнал открыт. Черновик
  // формы живёт в своих полях и перечитыванием не затирается.
  useEffect(() => {
    const refresh = () => {
      setAthletes(readCoachState(ls()).athletes);
      const nextLog = readCoachLog(ls());
      setStore((prev) => (JSON.stringify(prev) === JSON.stringify(nextLog) ? prev : nextLog));
    };
    const onVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') refresh();
    };
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', refresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const resetForm = () => {
    setKind('lift');
    setDate(localIsoDate());
    setExercise('');
    setSets('3');
    setReps('5');
    setWeight('');
    setRpe('');
    setNote('');
  };

  // Черновик/правка/пагинация/график принадлежали прошлому атлету — не тащим
  // их в форму нового.
  const resetDraftForAthlete = () => {
    setAthleteOpen(false);
    setConfirmDeleteId(null);
    setError(null);
    setEditingId(null);
    resetForm();
    setVisibleCount(LOG_PAGE_SIZE);
    setProgressExercise('');
  };

  // Если запись, которую правили, исчезла из журнала (удалили в другом месте) —
  // выходим из правки, но черновик в полях не стираем.
  useEffect(() => {
    if (!editingId) return;
    if (!store.items.some((e) => e.id === editingId)) setEditingId(null);
  }, [store, editingId]);

  // Удалённого атлета не оставляем выбранным «в никуда»: при переключении на
  // первого сбрасываем черновик так же, как при ручном выборе, иначе введённое
  // для исчезнувшего атлета молча сохранилось бы другому.
  useEffect(() => {
    if (athletes.length === 0) {
      if (athleteId) {
        setAthleteId('');
        resetDraftForAthlete();
      }
      return;
    }
    if (!athletes.some((a) => a.id === athleteId)) {
      setAthleteId(athletes[0].id);
      resetDraftForAthlete();
    }
  }, [athletes, athleteId]);

  const chooseAthlete = (nextId: string) => {
    setAthleteOpen(false);
    if (nextId === athleteId) return;
    setAthleteId(nextId);
    resetDraftForAthlete();
  };

  const athleteWrapRef = useRef<HTMLDivElement | null>(null);
  const athleteTriggerRef = useRef<HTMLButtonElement | null>(null);
  const athleteListbox = useListboxNav({
    open: athleteOpen,
    setOpen: setAthleteOpen,
    optionCount: athletes.length,
    selectedIndex: athletes.findIndex((a) => a.id === athleteId),
    onSelect: (index) => {
      const athlete = athletes[index];
      if (athlete) chooseAthlete(athlete.id);
    },
    wrapRef: athleteWrapRef,
    triggerRef: athleteTriggerRef,
  });

  const apply = (next: CoachLogStore): boolean => {
    if (!writeCoachLogChecked(ls(), next)) {
      setError(LOG_STORAGE_FAIL);
      return false;
    }
    setStore(next);
    setError((prev) => (prev === LOG_STORAGE_FAIL ? null : prev));
    return true;
  };

  const entries = useMemo(() => (athleteId ? entriesForAthlete(store, athleteId) : []), [store, athleteId]);
  const exercises = useMemo(() => (athleteId ? exercisesForAthlete(store, athleteId) : []), [store, athleteId]);
  const summary = useMemo(() => (athleteId ? logSummaryFor(store, athleteId) : null), [store, athleteId]);
  const trend = useMemo(() => (athleteId ? bodyweightTrend(store, athleteId) : null), [store, athleteId]);

  // Лучший подход по упражнению, выбранному в форме (или по первому известному).
  const bestExercise = exercise.trim() || exercises[0] || '';
  const best = useMemo(
    () => (athleteId && bestExercise ? bestSetFor(store, athleteId, bestExercise) : null),
    [store, athleteId, bestExercise],
  );

  // Прогресс: лучший записанный вес по датам для выбранного упражнения и
  // рекорды по всем упражнениям. Расчётного 1ПМ нет — только фактические веса.
  const selectedProgressExercise = exercises.includes(progressExercise) ? progressExercise : (exercises[0] ?? '');
  const progressSeries = useMemo(
    () =>
      athleteId && selectedProgressExercise ? exerciseProgressSeries(store, athleteId, selectedProgressExercise) : [],
    [store, athleteId, selectedProgressExercise],
  );
  const prs = useMemo(() => (athleteId ? allExercisePrs(store, athleteId) : []), [store, athleteId]);

  const buildInput = (): CoachLogInput =>
    kind === 'bodyweight'
      ? { athleteId, kind, date, weightKg: weight, note }
      : { athleteId, kind, date, exercise, sets, reps, weightKg: weight, rpe, note };

  const clearFormAfterSave = () => {
    setNote('');
    setWeight('');
    if (kind === 'lift') {
      setRpe('');
    }
  };

  const save = () => {
    const input = buildInput();
    if (editingId) {
      // updateCoachLogEntry не возвращает код ошибки — валидируем тем же движком.
      const probe = addCoachLogEntry(emptyCoachLog(), input, { id: 'probe' });
      if (probe.error) {
        setError(ERROR_TEXT[probe.error] ?? 'Не удалось сохранить запись.');
        return;
      }
      const next = updateCoachLogEntry(store, editingId, input);
      if (next === store) {
        setError('Не удалось изменить запись — проверьте поля.');
        return;
      }
      if (!apply(next)) return;
      setEditingId(null);
      setError(null);
      setConfirmDeleteId(null);
      clearFormAfterSave();
      return;
    }
    const res = addCoachLogEntry(store, input);
    if (res.error) {
      setError(ERROR_TEXT[res.error] ?? 'Не удалось сохранить запись.');
      return;
    }
    if (!apply(res.store)) return;
    setError(null);
    clearFormAfterSave();
  };

  const startEdit = (e: CoachLogEntry) => {
    setEditingId(e.id);
    setKind(e.kind);
    setDate(e.date);
    setExercise(e.exercise);
    setSets(e.kind === 'lift' ? String(e.sets) : '3');
    setReps(e.kind === 'lift' ? String(e.reps) : '5');
    setWeight(e.weightKg !== null ? String(e.weightKg) : '');
    setRpe(e.rpe !== null ? String(e.rpe) : '');
    setNote(e.note);
    setError(null);
    setConfirmDeleteId(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setError(null);
    clearFormAfterSave();
  };

  const askDelete = (id: string) => {
    if (confirmDeleteId === id) {
      const next = removeCoachLogEntry(store, id);
      if (next === store) {
        setConfirmDeleteId(null);
        return;
      }
      const ok = apply(next);
      setConfirmDeleteId(null);
      if (ok && editingId === id) {
        setEditingId(null);
        clearFormAfterSave();
      }
      return;
    }
    setConfirmDeleteId(id);
  };

  /** CSV-экспорт всех записей выбранного атлета (не только видимой страницы). */
  const exportCsv = async () => {
    if (!athleteId || exportingCsv) return;
    setExportingCsv(true);
    try {
      const name = athletes.find((a) => a.id === athleteId)?.name ?? '';
      const csv = buildCoachLogCsv(store, athleteId, name);
      const res = await saveTextFileApk(`coach-log-${localIsoDate()}.csv`, csv, 'text/csv;charset=utf-8');
      if (res === 'failed') {
        toastStore.error(L('Не удалось сохранить CSV журнала — попробуйте ещё раз.'));
        return;
      }
      const count = entriesForAthlete(store, athleteId).length;
      toastStore.success(
        pick(
          locale,
          `Журнал экспортирован в CSV (${count} записей): ${shareOutcomeText(res, locale)}`,
          `Log exported to CSV (${count} entries): ${shareOutcomeText(res, locale)}`,
        ),
      );
    } catch {
      toastStore.error(L('Не удалось сохранить CSV журнала — попробуйте ещё раз.'));
    } finally {
      setExportingCsv(false);
    }
  };

  if (athletes.length === 0) {
    return (
      <div data-log="no-athletes" style={{ ...cardStyle, fontSize: 12.5, color: colors.textMuted, lineHeight: 1.55 }}>
        {L(
          'В режиме тренера пока нет атлетов. Добавьте карточку в «Режим тренера» — журнал ведётся по атлетам, а не «в воздух».',
        )}
        {onOpenCoach && (
          <button
            type="button"
            data-log="open-coach"
            onClick={onOpenCoach}
            style={{ ...btn('primary'), marginTop: 10, minHeight: 44, width: '100%' }}
          >
            {L('Открыть Режим тренера')}
          </button>
        )}
      </div>
    );
  }

  const athleteName = athletes.find((a) => a.id === athleteId)?.name ?? '';
  const shownEntries = entries.slice(0, visibleCount);

  // Геометрия SVG-графика прогресса (viewBox 320×150): лучший записанный вес по
  // датам. Никаких расчётных 1ПМ — только фактические значения из записей.
  const CHART_W = 320;
  const CHART_H = 150;
  const CHART_PAD_X = 34;
  const CHART_PAD_Y = 20;
  const chartWeights = progressSeries.map((p) => p.weightKg);
  const chartMin = chartWeights.length ? Math.min(...chartWeights) : 0;
  const chartMax = chartWeights.length ? Math.max(...chartWeights) : 0;
  const chartSpan = chartMax - chartMin;
  const chartX = (i: number): number =>
    progressSeries.length <= 1
      ? CHART_W / 2
      : CHART_PAD_X + (i * (CHART_W - 2 * CHART_PAD_X)) / (progressSeries.length - 1);
  const chartY = (w: number): number =>
    chartSpan <= 0 ? CHART_H / 2 : CHART_H - CHART_PAD_Y - ((w - chartMin) / chartSpan) * (CHART_H - 2 * CHART_PAD_Y);
  const chartPolyline = progressSeries
    .map((p, i) => `${chartX(i).toFixed(1)},${chartY(p.weightKg).toFixed(1)}`)
    .join(' ');

  return (
    <div className="pf-log" data-log="root" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Выбор атлета + сводка */}
      <div style={cardStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
          <span aria-hidden="true" style={{ display: 'inline-flex', color: VIOLET }}>
            <NativeIcon name="activity" size={16} />
          </span>
          <div style={{ flex: 1, fontSize: 14, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{L('Журнал атлета')}</div>
          <button
            type="button"
            data-log="export-csv"
            onClick={() => void exportCsv()}
            disabled={entries.length === 0 || exportingCsv}
            aria-disabled={entries.length === 0 || exportingCsv}
            title={L('Скачать все записи журнала выбранного атлета в CSV')}
            style={{
              ...btn('ghost'),
              fontSize: 11.5,
              opacity: entries.length === 0 || exportingCsv ? 0.5 : 1,
              cursor: entries.length === 0 ? 'not-allowed' : exportingCsv ? 'wait' : 'pointer',
            }}
          >
            {exportingCsv ? L('Сохраняю…') : L('Экспорт CSV')}
          </button>
        </div>
        <label style={label('Атлет')} htmlFor="log-athlete">
          {L('Атлет')}
        </label>
        <div ref={athleteWrapRef} onKeyDown={athleteListbox.onKeyDown}>
          <button
            ref={athleteTriggerRef}
            type="button"
            id="log-athlete"
            value={athleteId}
            aria-label={L('Атлет журнала')}
            aria-haspopup="listbox"
            aria-expanded={athleteOpen}
            aria-controls={athleteOpen ? 'log-athlete-list' : undefined}
            data-log="athlete"
            onClick={() => setAthleteOpen((o) => !o)}
            style={{
              ...inputStyle,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              cursor: 'pointer',
              textAlign: 'left',
            }}
          >
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{athleteName}</span>
            <span aria-hidden="true" style={{ fontSize: 10, color: colors.textSubtle }}>
              {athleteOpen ? '▴' : '▾'}
            </span>
          </button>
          {athleteOpen && (
            <div
              id="log-athlete-list"
              role="listbox"
              aria-label={L('Атлет журнала')}
              style={{
                marginTop: 6,
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
                maxHeight: 240,
                overflowY: 'auto',
                padding: 4,
                borderRadius: 'var(--ath-radius-sm, 10px)',
                border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                background: colors.bgSolid,
              }}
            >
              {athletes.map((a, index) => {
                const active = a.id === athleteId;
                const highlighted = index === athleteListbox.activeIndex;
                return (
                  <button
                    key={a.id}
                    ref={(el) => {
                      athleteListbox.optionRefs.current[index] = el;
                    }}
                    type="button"
                    role="option"
                    aria-selected={active}
                    tabIndex={highlighted ? 0 : -1}
                    data-log="athlete-option"
                    data-value={a.id}
                    data-active={highlighted ? 'true' : undefined}
                    onFocus={() => athleteListbox.setActive(index)}
                    onClick={() => athleteListbox.select(index)}
                    style={{
                      minHeight: 44,
                      textAlign: 'left',
                      padding: '8px 10px',
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      border: `1px solid ${active ? withAlpha(VIOLET, '66') : 'transparent'}`,
                      background: active ? withAlpha(VIOLET, '20') : 'var(--surface-2, #181d26)',
                      color: 'var(--text, #f8fafc)',
                      fontSize: 12.5,
                      fontWeight: active ? 800 : 600,
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    {a.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {summary && (
          <div
            data-log="summary"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))',
              gap: 8,
              marginTop: 12,
            }}
          >
            {[
              { k: L('Записей'), v: String(summary.entries) },
              { k: L('Тоннаж 30 дн.'), v: summary.tonnage30 > 0 ? fmtKg(summary.tonnage30, locale) : '—' },
              {
                k: L('Вес тела'),
                v: trend
                  ? pick(
                      locale,
                      `${trend.to.weightKg} кг · ${trend.deltaKg > 0 ? '+' : ''}${trend.deltaKg} кг`,
                      `${trend.to.weightKg} kg · ${trend.deltaKg > 0 ? '+' : ''}${trend.deltaKg} kg`,
                    )
                  : L('мало данных'),
              },
            ].map((cell) => (
              <div
                key={cell.k}
                style={{
                  padding: '8px 10px',
                  borderRadius: 'var(--ath-radius-sm, 10px)',
                  background: 'var(--surface-2, #181d26)',
                  border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                }}
              >
                <div style={{ fontSize: 10.5, color: colors.textSubtle, fontWeight: 700 }}>{cell.k}</div>
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 800,
                    color: 'var(--text, #f8fafc)',
                    marginTop: 3,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {cell.v}
                </div>
              </div>
            ))}
          </div>
        )}
        {summary && summary.entries === 0 && (
          <div style={{ marginTop: 10, fontSize: 12, color: colors.textMuted }}>
            {pick(
              locale,
              `Записей у ${athleteName || 'атлета'} пока нет — добавьте первый подход или вес тела.`,
              `No entries for ${athleteName || 'athlete'} yet — add the first set or body weight.`,
            )}
          </div>
        )}
        {best && (
          <div data-log="best" style={{ marginTop: 10, fontSize: 12, color: 'var(--text-secondary, rgba(248,250,252,0.82))' }}>
            {locale === 'en' ? (
              <>
                Best recorded set · {bestExercise}: <strong>{best.weightKg} kg</strong> × {best.entry.reps} (
                {fmtDate(best.entry.date, locale)}) — this is the max across entries, not a calculated max.
              </>
            ) : (
              <>
                Лучший записанный подход · {bestExercise}: <strong>{best.weightKg} кг</strong> × {best.entry.reps} (
                {fmtDate(best.entry.date, locale)}) — это максимум среди записей, не расчётный максимум.
              </>
            )}
          </div>
        )}
      </div>

      {/* Новая запись / правка записи */}
      <div style={cardStyle} data-log="form">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
          <div data-log="form-title" style={{ flex: 1, fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>
            {editingId ? L('Правка записи') : L('Новая запись')}
          </div>
          {editingId && (
            <button type="button" onClick={cancelEdit} data-log="cancel-edit" style={btn('ghost')}>
              {L('Отмена')}
            </button>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
          {(['lift', 'bodyweight'] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={kind === k}
              data-log="kind"
              data-kind={k}
              onClick={() => {
                setKind(k);
                setError(null);
              }}
              style={{
                flex: 1,
                minHeight: 44,
                borderRadius: 'var(--ath-radius-sm, 10px)',
                cursor: 'pointer',
                fontSize: 12.5,
                fontWeight: 800,
                border: `1px solid ${kind === k ? withAlpha(VIOLET, '80') : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                background: kind === k ? withAlpha(VIOLET, '26') : 'var(--surface-2, #181d26)',
                color: kind === k ? 'var(--text, #f8fafc)' : colors.textMuted,
              }}
            >
              {k === 'lift' ? L('Подход') : L('Вес тела')}
            </button>
          ))}
        </div>

        <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))' }}>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={label('Дата')} htmlFor="log-date">
              {L('Дата')}
            </label>
            <input
              id="log-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              data-log="date"
              style={inputStyle}
            />
          </div>

          {kind === 'lift' ? (
            <>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={label('Упражнение')} htmlFor="log-exercise">
                  {L('Упражнение')}
                </label>
                <input
                  id="log-exercise"
                  value={exercise}
                  onChange={(e) => setExercise(e.target.value)}
                  autoComplete="off"
                  placeholder={L('Присед, жим лёжа, тяга…')}
                  data-log="exercise"
                  style={inputStyle}
                />
                {exercises.length > 0 && (
                  <div
                    data-log="exercise-suggestions"
                    style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}
                  >
                    {exercises.slice(0, 8).map((x) => (
                      <button
                        key={x}
                        type="button"
                        data-log="exercise-suggestion"
                        onClick={() => setExercise(x)}
                        style={{
                          minHeight: 44,
                          padding: '4px 10px',
                          borderRadius: 'var(--ath-radius-sm, 10px)',
                          border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
                          background: exercise === x ? withAlpha(VIOLET, '26') : 'var(--surface-2, #181d26)',
                          color: exercise === x ? 'var(--text, #f8fafc)' : colors.textMuted,
                          fontSize: 11.5,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {x}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <label style={label('Подходы')} htmlFor="log-sets">
                  {L('Подходы')}
                </label>
                <input
                  id="log-sets"
                  inputMode="numeric"
                  value={sets}
                  onChange={(e) => setSets(e.target.value)}
                  data-log="sets"
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={label('Повторы')} htmlFor="log-reps">
                  {L('Повторы')}
                </label>
                <input
                  id="log-reps"
                  inputMode="numeric"
                  value={reps}
                  onChange={(e) => setReps(e.target.value)}
                  data-log="reps"
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={label('Вес, кг')} htmlFor="log-weight">
                  {L('Вес, кг')}
                </label>
                <input
                  id="log-weight"
                  inputMode="decimal"
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  placeholder="—"
                  data-log="weight"
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={label('RPE')} htmlFor="log-rpe">
                  RPE (1–10)
                </label>
                <input
                  id="log-rpe"
                  inputMode="decimal"
                  value={rpe}
                  onChange={(e) => setRpe(e.target.value)}
                  placeholder="—"
                  data-log="rpe"
                  style={inputStyle}
                />
              </div>
            </>
          ) : (
            <div style={{ gridColumn: '1 / -1' }}>
              <label style={label('Вес тела, кг')} htmlFor="log-bw">
                {L('Вес тела, кг')}
              </label>
              <input
                id="log-bw"
                inputMode="decimal"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                placeholder="82.5"
                data-log="weight"
                style={inputStyle}
              />
            </div>
          )}

          <div style={{ gridColumn: '1 / -1' }}>
            <label style={label('Заметка')} htmlFor="log-note">
              {L('Заметка')}
            </label>
            <input
              id="log-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={L('Самочувствие, техника, замечания')}
              data-log="note"
              style={inputStyle}
            />
          </div>
        </div>

        {error && (
          <div role="alert" data-log="error" style={{ marginTop: 8, fontSize: 12, color: colors.danger }}>
            {LErr(error)}
          </div>
        )}
        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
          <button type="button" onClick={save} data-log="save" style={btn('primary')}>
            {editingId ? L('Сохранить изменения') : L('+ Записать')}
          </button>
        </div>
      </div>

      {/* Прогресс по упражнениям и рекорды: только фактические веса из записей */}
      <div style={cardStyle} data-log="progress">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <span aria-hidden="true" style={{ display: 'inline-flex', color: VIOLET }}>
            <NativeIcon name="chart" size={16} />
          </span>
          <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{L('Прогресс')}</div>
        </div>

        {exercises.length === 0 ? (
          <div data-log="progress-empty" style={{ fontSize: 12, color: colors.textMuted, lineHeight: 1.5 }}>
            {pick(
              locale,
              'Подходов с упражнениями пока нет. Добавьте первый подход — появится график лучшего записанного веса по датам.',
              'No exercise sets yet. Add the first set — a chart of the best recorded weight by date will appear.',
            )}
          </div>
        ) : (
          <>
            <div
              data-log="progress-exercises"
              role="group"
              aria-label={L('Упражнение для графика прогресса')}
              style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}
            >
              {exercises.map((x) => {
                const active = x === selectedProgressExercise;
                return (
                  <button
                    key={x}
                    type="button"
                    data-log="progress-exercise"
                    data-exercise={x}
                    aria-pressed={active}
                    onClick={() => setProgressExercise(x)}
                    style={{
                      minHeight: 44,
                      padding: '4px 10px',
                      borderRadius: 'var(--ath-radius-sm, 10px)',
                      border: `1px solid ${active ? withAlpha(VIOLET, '80') : 'var(--border-strong, rgba(255,255,255,0.16))'}`,
                      background: active ? withAlpha(VIOLET, '26') : 'var(--surface-2, #181d26)',
                      color: active ? 'var(--text, #f8fafc)' : colors.textMuted,
                      fontSize: 11.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {x}
                  </button>
                );
              })}
            </div>
            {progressSeries.length === 0 ? (
              <div data-log="progress-empty" style={{ fontSize: 12, color: colors.textMuted, lineHeight: 1.5 }}>
                {pick(
                  locale,
                  `У упражнения «${selectedProgressExercise}» нет записей с весом — график веса не построить. Записи без веса остаются в списке и в тоннаж не входят.`,
                  `Exercise «${selectedProgressExercise}» has no weighted entries — no weight chart can be built. Entries without weight stay in the list and are excluded from tonnage.`,
                )}
              </div>
            ) : (
              <>
                <div data-log="progress-summary" style={{ fontSize: 11.5, color: colors.textMuted, marginBottom: 4 }}>
                  {pick(
                    locale,
                    `Лучший записанный вес по датам · ${selectedProgressExercise} · точек: ${progressSeries.length} (это максимум среди записей, не расчётный 1ПМ)`,
                    `Best recorded weight by date · ${selectedProgressExercise} · points: ${progressSeries.length} (this is the max across entries, not a calculated 1RM)`,
                  )}
                </div>
                <svg
                  data-log="progress-chart"
                  role="img"
                  aria-label={pick(
                    locale,
                    `График лучшего записанного веса: ${selectedProgressExercise}, точек ${progressSeries.length}`,
                    `Best recorded weight chart: ${selectedProgressExercise}, points ${progressSeries.length}`,
                  )}
                  viewBox={`0 0 ${CHART_W} ${CHART_H}`}
                  width="100%"
                  height={160}
                  style={{ display: 'block', overflow: 'visible' }}
                >
                  <line
                    x1={CHART_PAD_X}
                    y1={CHART_H - CHART_PAD_Y}
                    x2={CHART_W - CHART_PAD_X}
                    y2={CHART_H - CHART_PAD_Y}
                    stroke="var(--border-strong, rgba(255,255,255,0.16))"
                    strokeWidth={1}
                  />
                  <text x={4} y={CHART_PAD_Y + 4} fill={colors.textSubtle} fontSize={10}>
                    {chartMax} {locale === 'en' ? 'kg' : 'кг'}
                  </text>
                  <text x={4} y={CHART_H - CHART_PAD_Y + 4} fill={colors.textSubtle} fontSize={10}>
                    {chartMin} {locale === 'en' ? 'kg' : 'кг'}
                  </text>
                  {progressSeries.length > 1 && (
                    <polyline points={chartPolyline} fill="none" stroke={VIOLET} strokeWidth={2} />
                  )}
                  {progressSeries.map((p, i) => (
                    <circle
                      key={`${p.date}-${p.entryId}`}
                      data-log="progress-point"
                      data-date={p.date}
                      data-weight={p.weightKg}
                      cx={chartX(i)}
                      cy={chartY(p.weightKg)}
                      r={4}
                      fill={VIOLET}
                    />
                  ))}
                </svg>
                <div
                  data-log="progress-points"
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 6,
                    marginTop: 6,
                    fontSize: 11,
                    color: colors.textMuted,
                  }}
                >
                  {progressSeries.map((p) => (
                    <span
                      key={`${p.date}-${p.entryId}-label`}
                      data-log="progress-point-label"
                      style={{
                        padding: '2px 8px',
                        borderRadius: 'var(--ath-radius-sm, 10px)',
                        background: 'var(--surface-2, #181d26)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {fmtDate(p.date, locale)} · {p.weightKg} {locale === 'en' ? 'kg' : 'кг'} × {p.reps}
                    </span>
                  ))}
                </div>
              </>
            )}

            <div style={{ marginTop: 12 }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text, #f8fafc)', marginBottom: 6 }}>
                {L('Личные рекорды по упражнениям')}
              </div>
              {prs.length === 0 ? (
                <div data-log="pr-empty" style={{ fontSize: 11.5, color: colors.textMuted, lineHeight: 1.5 }}>
                  {pick(
                    locale,
                    'Записей с весом пока нет — рекорды по упражнениям появятся после первого подхода с весом.',
                    'No weighted entries yet — exercise records will appear after the first weighted set.',
                  )}
                </div>
              ) : (
                <div data-log="pr-list" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {prs.map((row) => (
                    <div
                      key={row.exercise}
                      data-log="pr-item"
                      data-exercise={row.exercise}
                      style={{
                        display: 'flex',
                        alignItems: 'baseline',
                        gap: 6,
                        flexWrap: 'wrap',
                        padding: '6px 10px',
                        borderRadius: 'var(--ath-radius-sm, 10px)',
                        background: 'var(--surface-2, #181d26)',
                        border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                        fontSize: 12,
                        color: 'var(--text-secondary, rgba(248,250,252,0.82))',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      <span style={{ fontWeight: 800, color: 'var(--text, #f8fafc)' }}>{row.exercise}</span>
                      <span>
                        <strong>
                          {row.best.weightKg} {locale === 'en' ? 'kg' : 'кг'}
                        </strong>{' '}
                        × {row.best.entry.reps}
                      </span>
                      <span style={{ color: colors.textSubtle, fontSize: 11 }}>
                        ({fmtDate(row.best.entry.date, locale)})
                        {row.best.times > 1
                          ? pick(
                              locale,
                              ` · вес повторялся ${row.best.times} раз`,
                              ` · weight repeated ${row.best.times} times`,
                            )
                          : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Записи */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {entries.length === 0 && (
          <div data-log="empty" style={{ ...cardStyle, fontSize: 12.5, color: colors.textMuted }}>
            {pick(
              locale,
              'Записей нет. Первая запись — например, текущий вес тела или рабочий подход.',
              'No entries. The first entry could be your current body weight or a working set.',
            )}
          </div>
        )}
        {shownEntries.map((e) => (
          <div
            key={e.id}
            data-log="item"
            data-entry-id={e.id}
            data-kind={e.kind}
            data-editing={editingId === e.id ? 'true' : undefined}
            style={{ ...cardStyle, padding: 12 }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #f8fafc)', wordBreak: 'break-word' }}>
                  {e.kind === 'bodyweight' ? L('Вес тела') : e.exercise}
                </div>
                <div
                  style={{
                    fontSize: 12.5,
                    color: 'var(--text-secondary, rgba(248,250,252,0.82))',
                    marginTop: 3,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {e.kind === 'bodyweight'
                    ? `${e.weightKg} ${locale === 'en' ? 'kg' : 'кг'}`
                    : `${e.sets}×${e.reps}${e.weightKg !== null ? ` × ${e.weightKg} ${locale === 'en' ? 'kg' : 'кг'}` : ''}${e.rpe !== null ? ` · RPE ${e.rpe}` : ''}`}
                </div>
                {e.note && <div style={{ fontSize: 11.5, color: colors.textMuted, marginTop: 4 }}>{e.note}</div>}
                <div style={{ fontSize: 10.5, color: colors.textSubtle, marginTop: 5 }}>{fmtDate(e.date, locale)}</div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flexShrink: 0 }}>
                <button
                  type="button"
                  onClick={() => startEdit(e)}
                  aria-label={pick(locale, 'Изменить запись', 'Edit entry')}
                  data-log="edit"
                  style={{
                    minHeight: 44,
                    minWidth: 44,
                    padding: '4px 9px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    cursor: 'pointer',
                    fontSize: 12,
                    fontWeight: 800,
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    background: editingId === e.id ? withAlpha(VIOLET, '26') : 'transparent',
                    color: editingId === e.id ? 'var(--text, #f8fafc)' : colors.textMuted,
                  }}
                >
                  ✎
                </button>
                <button
                  type="button"
                  onClick={() => askDelete(e.id)}
                  aria-label={pick(locale, 'Удалить запись', 'Delete entry')}
                  data-log="delete"
                  style={{
                    minHeight: 44,
                    minWidth: 44,
                    padding: '4px 9px',
                    borderRadius: 'var(--ath-radius-sm, 10px)',
                    cursor: 'pointer',
                    fontSize: 11,
                    fontWeight: 800,
                    border: `1px solid ${confirmDeleteId === e.id ? 'rgba(239,68,68,0.6)' : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                    background: confirmDeleteId === e.id ? 'rgba(239,68,68,0.2)' : 'transparent',
                    color: confirmDeleteId === e.id ? '#fecaca' : colors.textMuted,
                  }}
                >
                  {confirmDeleteId === e.id ? L('Точно?') : '✕'}
                </button>
              </div>
            </div>
          </div>
        ))}
        {entries.length > shownEntries.length && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              data-log="more"
              onClick={() => setVisibleCount((n) => n + LOG_PAGE_SIZE)}
              style={btn('ghost')}
            >
              {L('Показать ещё')} ({Math.min(LOG_PAGE_SIZE, entries.length - shownEntries.length)})
            </button>
            <div style={{ fontSize: 11.5, color: colors.textSubtle, textAlign: 'center' }}>
              {pick(
                locale,
                `Показаны ${shownEntries.length} из ${entries.length}. Старые записи не удалены — они участвуют в тоннаже.`,
                `Showing ${shownEntries.length} of ${entries.length}. Older entries are not deleted — they count toward tonnage.`,
              )}
            </div>
          </div>
        )}
        {entries.length > LOG_PAGE_SIZE && entries.length <= shownEntries.length && (
          <div style={{ fontSize: 11.5, color: colors.textSubtle, textAlign: 'center' }}>
            {pick(
              locale,
              `Показаны все ${entries.length} записей. Старые записи не удалены — они участвуют в тоннаже.`,
              `Showing all ${entries.length} entries. Older entries are not deleted — they count toward tonnage.`,
            )}
          </div>
        )}
      </div>

      <div style={{ fontSize: 11.5, color: colors.textSubtle, lineHeight: 1.55, padding: '0 4px' }}>
        {pick(
          locale,
          'Тоннаж = подходы × повторы × вес по вашим записям за 30 дней. Записи без веса в тоннаж не входят. Нормативов, процентов от максимума и прогнозов приложение не считает.',
          'Tonnage = sets × reps × weight from your entries over 30 days. Entries without weight are excluded. The app does not calculate standards, percentages of max, or forecasts.',
        )}
      </div>
    </div>
  );
};
