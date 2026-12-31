/**
 * CardioDiary.tsx — встроенный «Кардио-дневник» Профиля (вкладка Дневники).
 * Журнал кардио-сессий (he_cardio_sessions) из cardio-diary.engine:
 * запись сессии (тип/минуты/ЧСС/RPE), статистика 7/28 дней, журнал с удалением,
 * план vs факт активного кардио-цикла (adherence текущей недели).
 * Единый источник с кардио-конструктором — записи видны и там, и здесь.
 */
import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { colors, glassCard, inputStyle, labelStyle, selectStyle, withAlpha } from '../../ui';
import { formatProfileDate, pick, shareOutcomeText, tr, useLocale } from '../../profile-i18n';
import { NativeIcon, type NativeIconName } from '../../../../native/NativeIcons';
import {
  btnBase,
  btnPrimary,
  chip,
  chipActive,
  diaryShell,
  header as diaryHeaderStyle,
  glassSection,
  heroCard,
  main as pageMain,
  sectionTitle,
  statCard,
  tableTh,
  tableTd,
} from '../diary-page-styles';
import { DiaryHeader } from '../DiaryHeader';
import { saveCsvApk, printHtmlApk } from '../../../../../core/apk-share';
import { ruCount, RU_SESSIONS, RU_TRAININGS } from '../../../../../engines/ru-plural';
import { ConfirmDialogProvider, useConfirmDialog } from '../../../TrainingScreen_parts/ConfirmDialog';
import { useAndroidBackHandler } from '../../../../../core/use-android-back';
import { toastStore } from '../../../../../core/toast';
import { isNativeApp } from '../../../../../core/app-platform';
import { localIsoDate, localIsoDateOffset } from '../../../../../core/local-date';
import { buildCsv } from '../../diary-csv';
import {
  loadCardioLog,
  getCardioLogArchived,
  saveCardioLogEntryChecked,
  removeCardioLogEntryChecked,
  replaceCardioLogChecked as replaceCardioLog,
  importCardioEntriesChecked,
  cardioLogStats,
  cardioWeekAdherence,
  estimateCardioEntryKcal,
  cardioPaceOrSpeed,
  validateCardioLogFields,
  cardioHrCompliance,
  sanitizeCardioSport,
  CARDIO_LOG_KEY,
  CARDIO_LOG_ARCHIVE_KEY,
  CARDIO_LOG_CAP,
  CARDIO_SPORTS,
  CARDIO_SPORT_RU,
  type CardioSport,
  type CardioLogEntry,
} from '../../../../../engines/lms/cardio-diary.engine';
import {
  loadActiveCardioCycle,
  cardioWeekForDate,
  cardioCoachHints,
  cardioLegDayForDate,
  CARDIO_PHASE_LABELS,
  type CardioType,
} from '../../../../../engines/lms/cardio.engine';
import { getWeightLog } from '../../../../../engines/profile-store';
import {
  buildWeeklyHistogram,
  computeDistribution,
  computeExtremes,
  computeStreak,
  escapeHtml,
} from '../../diary-helpers';
import type { DiaryWindowProps } from '../../DiaryWindow';
import { parseCardioImport, CARDIO_IMPORT_INSTRUCTIONS } from '../../../../../engines/cardio-import.engine';

const ACCENT = colors.primary;

const HINT_COLOR: Record<string, string> = {
  test: colors.primary,
  deload: '#fbbf24',
  taper: '#eab308',
  peak: '#f87171',
};
const HINT_ICON: Record<string, NativeIconName> = {
  test: 'flask',
  deload: 'heart',
  taper: 'trendingDown',
  peak: 'award',
};

const TYPES: { id: CardioType; label: string; color: string }[] = [
  { id: 'zone2', label: 'Zone 2', color: colors.primary },
  { id: 'miss', label: 'MISS', color: '#60a5fa' },
  { id: 'hiit', label: 'HIIT', color: '#a78bfa' },
  { id: 'recovery', label: 'Recovery', color: '#94a3b8' },
];

function todayIso(): string {
  return localIsoDate();
}

function newId(): string {
  return 'c-' + Date.now() + '-' + Math.floor(Math.random() * 1e6);
}

interface CardioUndoSnapshot {
  liveRaw: string | null;
  archiveRaw: string | null;
}

function readRawKey(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function snapshotCardioStorage(): CardioUndoSnapshot {
  return {
    liveRaw: readRawKey(CARDIO_LOG_KEY),
    archiveRaw: readRawKey(CARDIO_LOG_ARCHIVE_KEY),
  };
}

/** Атомарно возвращает live+архив к raw-снимку с read-back и откатом при сбое. */
function restoreCardioSnapshot(snapshot: CardioUndoSnapshot): boolean {
  const pairs: [string, string | null][] = [
    [CARDIO_LOG_ARCHIVE_KEY, snapshot.archiveRaw],
    [CARDIO_LOG_KEY, snapshot.liveRaw],
  ];
  const baseline: [string, string | null][] = pairs.map(([key]) => [key, readRawKey(key)]);
  for (const [key, raw] of pairs) {
    try {
      if (raw === null) {
        if (localStorage.getItem(key) !== null) localStorage.removeItem(key);
      } else if (localStorage.getItem(key) !== raw) {
        localStorage.setItem(key, raw);
      }
      if (localStorage.getItem(key) !== raw) throw new Error('read-back');
    } catch {
      for (const [rollbackKey, rollbackRaw] of baseline) {
        try {
          if (rollbackRaw === null) localStorage.removeItem(rollbackKey);
          else localStorage.setItem(rollbackKey, rollbackRaw);
        } catch {
          /* rollback is best-effort */
        }
      }
      return false;
    }
  }
  return true;
}

const CardioDiaryInner: React.FC<DiaryWindowProps> = ({ open, onClose, onDataChange }) => {
  const locale = useLocale();
  const L = (ru: string) => tr(locale, ru);
  const { confirm } = useConfirmDialog();
  const [log, setLog] = useState<CardioLogEntry[]>(() => loadCardioLog());
  const [date, setDate] = useState(todayIso());
  const [type, setType] = useState<CardioType>('zone2');
  const [minutes, setMinutes] = useState('30');
  const [rpe, setRpe] = useState('');
  const [hr, setHr] = useState('');
  const [km, setKm] = useState('');
  const [notes, setNotes] = useState('');
  // Ручная запись интервалов без таймера: «сделал 6 из 8» должно попадать
  // в журнал, а не только в текст заметки.
  const [intPlanned, setIntPlanned] = useState('');
  const [intDone, setIntDone] = useState('');
  // Спринт 5.2: дисциплина записи. Форма профиля — второй вход в дневник, и
  // без этого поля ручные сессии навсегда оставались <другое> (мимо разбивки TID).
  // По умолчанию <другое>: не выдумываем — чип в один тап.
  const [sport, setSport] = useState<CardioSport>('other');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [undo, setUndo] = useState<CardioUndoSnapshot | null>(null);
  const [showArchive, setShowArchive] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const archivePanelRef = useRef<HTMLElement | null>(null);
  const prevArchiveOpenRef = useRef(false);
  const archiveOpenRef = useRef(false);
  archiveOpenRef.current = showArchive;
  const [range, setRange] = useState<'all' | '7' | '30' | '90'>('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [importPreview, setImportPreview] = useState<{
    entries: CardioLogEntry[];
    warnings: string[];
    format: string;
    fileName: string;
  } | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [showImportHelp, setShowImportHelp] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  // АПК: «назад» закрывает верхний слой (превью импорта/справку/архив), а не уводит из дневника.
  useAndroidBackHandler(!!importPreview || showImportHelp, () => {
    if (importPreview) setImportPreview(null);
    else setShowImportHelp(false);
  });
  useAndroidBackHandler(open !== false && showArchive && !importPreview && !showImportHelp, () =>
    setShowArchive(false),
  );
  // Окно дневника — модальный диалог: scroll-lock, Escape, фокус на «Назад» и возврат фокуса.
  useEffect(() => {
    if (open === false) return;
    const prevFocus = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    const prevOverflow = typeof document !== 'undefined' ? document.body.style.overflow : '';
    if (typeof document !== 'undefined') document.body.style.overflow = 'hidden';
    const focusablesIn = (container: HTMLElement | null): HTMLElement[] => {
      if (!container) return [];
      return Array.from(
        container.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      ).filter(
        (el) =>
          !el.hasAttribute('disabled') &&
          el.getAttribute('aria-hidden') !== 'true' &&
          el.getAttribute('tabindex') !== '-1' &&
          !(el instanceof HTMLInputElement && el.type === 'hidden') &&
          !el.closest('[aria-hidden="true"]'),
      );
    };
    const trapTab = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const root = rootRef.current;
      if (!root) return;
      const nested = Array.from(
        document.querySelectorAll<HTMLElement>(
          '.train-confirm, [data-cardio="select-backdrop"], [role="menu"], [role="dialog"][aria-modal="true"]',
        ),
      ).filter((el) => el !== root && !el.contains(root));
      const container = nested.length ? nested[nested.length - 1] : root;
      const items = focusablesIn(container);
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement as HTMLElement | null;
      const inside = Boolean(active && container.contains(active));
      if (e.shiftKey) {
        if (!inside || active === first || active === container) {
          e.preventDefault();
          last.focus();
        }
      } else if (!inside || active === last || active === container) {
        e.preventDefault();
        first.focus();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Tab') {
        trapTab(e);
        return;
      }
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (archiveOpenRef.current) {
        e.preventDefault();
        e.stopImmediatePropagation();
        setShowArchive(false);
        return;
      }
      e.preventDefault();
      onCloseRef.current?.();
    };
    window.addEventListener('keydown', onKey);
    const closeBtn = rootRef.current?.querySelector<HTMLElement>('[data-diary-close]');
    try {
      (closeBtn ?? rootRef.current)?.focus?.();
    } catch {
      /* focus is best-effort */
    }
    return () => {
      window.removeEventListener('keydown', onKey);
      const restoreOverflow = () => {
        if (typeof document !== 'undefined' && !document.querySelector('.cardio-window')) {
          document.body.style.overflow = prevOverflow;
        }
      };
      restoreOverflow();
      Promise.resolve().then(restoreOverflow);
      try {
        if (prevFocus && prevFocus.isConnected && typeof prevFocus.focus === 'function') prevFocus.focus();
      } catch {
        /* focus return is best-effort */
      }
    };
  }, [open]);

  // Панель архива: фокус и подскролл при открытии, возврат фокуса на «••• Ещё» при закрытии.
  useEffect(() => {
    if (open === false) {
      prevArchiveOpenRef.current = false;
      return;
    }
    if (showArchive) {
      const panel = archivePanelRef.current;
      if (panel) {
        try {
          panel.focus();
        } catch {
          /* focus is best-effort */
        }
        try {
          panel.scrollIntoView?.({ block: 'nearest' });
        } catch {
          /* scroll is best-effort */
        }
      }
    } else if (prevArchiveOpenRef.current) {
      try {
        rootRef.current?.querySelector<HTMLElement>('button[aria-label="••• Ещё"]')?.focus();
      } catch {
        /* focus return is best-effort */
      }
    }
    prevArchiveOpenRef.current = showArchive;
  }, [showArchive, open]);

  // Тип тоста задаётся явно: тексты тостов в v2 без эмодзи-префиксов (UI-W2b).
  const flashMsg = (m: string, kind: 'error' | 'success' | 'info' = 'info') => {
    if (kind === 'error') toastStore.error(m);
    else if (kind === 'success') toastStore.success(m);
    else toastStore.info(m);
  };
  const scrollToTop = () => {
    const el = rootRef.current;
    if (!el) return;
    if (typeof el.scrollTo === 'function') el.scrollTo({ top: 0, behavior: 'smooth' });
    else el.scrollTop = 0;
  };

  const reload = useCallback(() => {
    setLog(loadCardioLog());
    onDataChange?.();
  }, [onDataChange]);

  const handleImportFile = async (file: File) => {
    const lowName = file.name.toLowerCase();
    const isBinary = lowName.endsWith('.zip') || lowName.endsWith('.fit');
    setImportBusy(true);
    try {
      let parsed: ReturnType<typeof parseCardioImport>;
      if (isBinary) {
        const buf = await file.arrayBuffer();
        parsed = parseCardioImport(file.name, buf);
      } else {
        const text = await file.text();
        parsed = parseCardioImport(file.name, text);
      }
      if (parsed.entries.length === 0) {
        flashMsg(`Импорт не удался: ${parsed.warnings[0] || 'нет записей'}`, 'error');
        setImportPreview({ entries: [], warnings: parsed.warnings, format: parsed.format, fileName: file.name });
      } else {
        setImportPreview({
          entries: parsed.entries,
          warnings: parsed.warnings,
          format: parsed.format,
          fileName: file.name,
        });
        flashMsg(`Распознано: ${ruCount(parsed.entries.length, RU_TRAININGS)} (${parsed.format}) — проверьте превью`);
      }
    } catch (e) {
      flashMsg(`Ошибка чтения файла: ${(e as Error).message}`, 'error');
    } finally {
      setImportBusy(false);
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };
  const confirmImport = () => {
    if (!importPreview || importPreview.entries.length === 0) return;
    const prev = loadCardioLog();
    const snapshot = snapshotCardioStorage();
    // P2-аудит: один атомарный вызов + ДЕДУП. Раньше импорт просто склеивал
    // массивы: повторный импорт того же .fit/.tcx удваивал журнал.
    const incoming = importPreview.entries;
    const merged = importCardioEntriesChecked(incoming);
    if (!merged) {
      flashMsg('Не удалось импортировать кардио: недостаточно места на устройстве', 'error');
      return;
    }
    setUndo(snapshot);
    const added = merged.length - prev.length;
    reload();
    flashMsg(
      added > 0
        ? `Импортировано: ${ruCount(added, RU_TRAININGS)}`
        : `Новых записей нет — дубликаты пропущены (${incoming.length})`,
      added > 0 ? 'success' : 'info',
    );
    setImportPreview(null);
  };

  // Загрузить запись в форму для редактирования (та же id — save заменяет).
  const startEdit = (e: CardioLogEntry) => {
    setEditingId(e.id);
    setDate(e.date);
    setType(e.type);
    setMinutes(String(e.durationMin));
    setRpe(e.rpe != null ? String(e.rpe) : '');
    setHr(e.avgHr != null ? String(e.avgHr) : '');
    setKm(e.distanceKm != null ? String(e.distanceKm) : '');
    setIntPlanned(e.intervalsPlanned != null ? String(e.intervalsPlanned) : '');
    setIntDone(e.intervalsDone != null ? String(e.intervalsDone) : '');
    setNotes(e.notes ?? '');
    // Спринт 5.2: правка не должна терять дисциплину записи.
    setSport(sanitizeCardioSport(e.sport));
  };

  const stats7 = useMemo(() => cardioLogStats(log, 7), [log]);
  const stats28 = useMemo(() => cardioLogStats(log, 28), [log]);

  // План vs факт активного цикла: текущая неделя по дате (неделя 1 = startDate).
  const adherence = useMemo(() => {
    try {
      const cycle = loadActiveCardioCycle();
      if (!cycle) return null;
      const weekForDate = cardioWeekForDate(cycle, todayIso(), cycle.startDate);
      const currentWeek = Math.min(weekForDate ? weekForDate.week : 1, cycle.totalWeeks);
      const weekPhase = cycle.weeks.find((w) => w.week === currentWeek)?.phase ?? null;
      return { cycle, weekPhase, ...cardioWeekAdherence(cycle, currentWeek, log, cycle.startDate) };
    } catch {
      return null;
    }
  }, [log]);

  // Тренерская подсказка текущей недели (замер/делод/taper/пик).
  const weekHint = useMemo(() => {
    try {
      const cycle = loadActiveCardioCycle();
      if (!cycle) return null;
      const weekForDate = cardioWeekForDate(cycle, todayIso(), cycle.startDate);
      const currentWeek = Math.min(weekForDate ? weekForDate.week : 1, cycle.totalWeeks);
      return cardioCoachHints(cycle).find((h) => h.week === currentWeek && h.kind !== 'work') ?? null;
    } catch {
      return null;
    }
  }, []);

  // Дни тяжёлых ног активного цикла: Set дат журнала-дней ног + «сегодня».
  const activeCycle = useMemo(() => {
    try {
      return loadActiveCardioCycle();
    } catch {
      return null;
    }
  }, []);
  const legDayDates = useMemo(() => {
    const s = new Set<string>();
    if (!activeCycle) return s;
    for (const e of log) {
      const info = cardioLegDayForDate(activeCycle, e.date);
      if (info?.isLegDay) s.add(e.date);
    }
    return s;
  }, [activeCycle, log]);
  const todayLegDay = useMemo(() => (activeCycle ? cardioLegDayForDate(activeCycle, todayIso()) : null), [activeCycle]);
  // Архив (записи сверх лимита 500) читаем безопасно, показываем панель и включаем в экспорт.
  const archiveEntries = useMemo(() => getCardioLogArchived(), [log, showArchive, open]);
  const exportEntries = useMemo(
    () => [
      ...log.map((entry) => ({ entry, archived: false })),
      ...archiveEntries.map((entry) => ({ entry, archived: true })),
    ],
    [log, archiveEntries],
  );

  const warnings = useMemo(() => validateCardioLogFields({ rpe, hr, km, minutes }), [rpe, hr, km, minutes]);

  // Фильтр по периоду/поиску + пагинация (консистентно с остальными дневниками)
  const filteredLog = useMemo(() => {
    let out = log;
    if (range !== 'all') {
      const days = Number(range);
      const cutoffIso = localIsoDateOffset(-(days - 1));
      out = out.filter((e) => e.date >= cutoffIso);
    }
    const q = query.trim().toLowerCase();
    if (q)
      out = out.filter(
        (e) =>
          e.date.includes(q) ||
          e.type.toLowerCase().includes(q) ||
          String(e.notes ?? '')
            .toLowerCase()
            .includes(q),
      );
    return out;
  }, [log, range, query]);
  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(filteredLog.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredLog.slice((safePage - 1) * pageSize, safePage * pageSize);

  const hrCompliance = useMemo(() => {
    if (!activeCycle) return null;
    try {
      return cardioHrCompliance(activeCycle, log, { days: 28 });
    } catch {
      return null;
    }
  }, [activeCycle, log]);

  const weeklyHistogram = useMemo(
    () => buildWeeklyHistogram(log.map((e) => ({ date: e.date, value: e.durationMin }))),
    [log],
  );
  const distribution = useMemo(
    () => computeDistribution(log.filter((e) => e.completed).map((e) => e.durationMin)),
    [log],
  );
  const extremes = useMemo(() => {
    if (log.length === 0)
      return { min: null, max: null } as {
        min: { date: string; value: number } | null;
        max: { date: string; value: number } | null;
      };
    let min: { date: string; value: number } | null = null;
    let max: { date: string; value: number } | null = null;
    for (const e of log) {
      const v = e.durationMin;
      if (!Number.isFinite(v)) continue;
      if (!min || v < min.value) min = { date: e.date, value: v };
      if (!max || v > max.value) max = { date: e.date, value: v };
    }
    return { min, max };
  }, [log]);
  const streak = useMemo(() => computeStreak(log.filter((e) => e.completed).map((e) => ({ date: e.date }))), [log]);

  const add = () => {
    const w = validateCardioLogFields({ rpe, hr, km, minutes });
    if (Object.keys(w).length) {
      const msg = Object.values(w).join(' · ');
      flashMsg(`${msg}`, 'error');
      // не блокируем — сохраняем клампнутые значения, но подсвечиваем проблему
    }
    // Унифицированный кламп 1–600 мин (как в validateCardioLogFields), было 5–180
    const rawDur = Number(String(minutes).replace(',', '.'));
    const dur = Number.isFinite(rawDur) ? Math.max(1, Math.min(600, Math.round(rawDur))) : 30;
    if (dur < 1 || dur > 600) {
      flashMsg('Длительность 1–600 мин', 'error');
      return;
    }
    let weight: number | null = null;
    try {
      const weights = getWeightLog();
      const sorted = Array.isArray(weights)
        ? [...weights].filter((e) => Number.isFinite(e.weight)).sort((a, b) => (a.date < b.date ? 1 : -1))
        : [];
      if (sorted.length > 0) weight = sorted[0].weight;
    } catch {
      /* ignore */
    }
    // Правка существующей записи: сохраняем поля, которых нет в форме
    // (мощность, decoupling из FIT, source/updatedAt). Раньше редактирование
    // пересоздавало запись с нуля и теряло импортированные метрики.
    const prev = editingId ? log.find((e) => e.id === editingId) : undefined;
    // Подходы: план обязателен, пустое «сделано» = все по плану (так в placeholder).
    const plannedN = Number(intPlanned) > 0 ? Math.min(30, Math.max(1, Math.round(Number(intPlanned)))) : undefined;
    const doneN =
      plannedN != null
        ? intDone.trim() === ''
          ? plannedN
          : Math.max(0, Math.min(plannedN, Math.round(Number(intDone) || 0)))
        : undefined;
    const entry: CardioLogEntry = {
      ...(prev ?? {}),
      id: editingId ?? newId(),
      date,
      type,
      durationMin: dur,
      completed: prev?.completed ?? true,
      rpe:
        Number(String(rpe).replace(',', '.')) > 0
          ? Math.max(1, Math.min(10, Math.round(Number(String(rpe).replace(',', '.')))))
          : undefined,
      avgHr:
        Number(String(hr).replace(',', '.')) > 0
          ? Math.max(20, Math.min(260, Math.round(Number(String(hr).replace(',', '.')))))
          : undefined,
      // Ккал: если правится только заметка/RPE (тип и минуты те же) — импортированное
      // значение не пересчитываем, иначе правка текста меняет расход и TSS.
      calories:
        prev && prev.type === type && prev.durationMin === dur && prev.calories != null
          ? prev.calories
          : estimateCardioEntryKcal(type, dur, weight ?? undefined, { sport: sanitizeCardioSport(sport) }),
      distanceKm:
        Number(String(km).replace(',', '.')) > 0
          ? Math.max(0, Math.min(200, Math.round(Number(String(km).replace(',', '.')) * 10) / 10))
          : undefined,
      intervalsPlanned: plannedN,
      intervalsDone: doneN,
      notes: notes.trim() ? notes.trim().slice(0, 300) : undefined,
      // Спринт 5.2/5.3: дисциплина + provenance. Раньше форма профиля не писала
      // ни то, ни другое — запись была анонимной для разбивки TID.
      sport: sanitizeCardioSport(sport),
      source: prev?.source ?? 'manual',
    };
    const snapshot = snapshotCardioStorage();
    const saved = saveCardioLogEntryChecked(entry);
    if (!saved) {
      flashMsg('Не удалось сохранить сессию: недостаточно места на устройстве', 'error');
      return;
    }
    setUndo(snapshot);
    setEditingId(null);
    setNotes('');
    setIntPlanned('');
    setIntDone('');
    reload();
    flashMsg(editingId ? 'Сессия обновлена' : 'Сессия записана', 'success');
  };

  const remove = (id: string) => {
    const snapshot = snapshotCardioStorage();
    const next = removeCardioLogEntryChecked(id);
    if (!next) {
      flashMsg('Не удалось удалить сессию: недостаточно места на устройстве', 'error');
      return;
    }
    setUndo(snapshot);
    reload();
  };

  // Откат последнего изменения (добавление/обновление/удаление/импорт/очистка):
  // восстанавливаем raw-снимок live и архива атомарно (read-back/rollback).
  const restoreUndo = () => {
    if (!undo) return;
    if (!restoreCardioSnapshot(undo)) {
      flashMsg('Не удалось отменить изменение: недостаточно места на устройстве', 'error');
      return;
    }
    setUndo(null);
    reload();
    flashMsg('↩ Изменение отменено', 'info');
  };

  const exportCsv = () => {
    // Спринт 5.2: колонка «Дисциплина» — иначе данные уходят из приложения, а
    // круговой импорт теряет дисциплину (её больше некуда восстановить).
    const head = [
      'Дата',
      'Тип',
      'Дисциплина',
      'Минуты',
      'Км',
      'Темп/скорость',
      'Ккал',
      'ЧСС ср.',
      'RPE',
      'День ног',
      'Заметка',
      'Завершено',
      'Архив',
    ];
    // Единый CSV-слой: RFC 4180 + защита от формульной инъекции (= + - @).
    const body = exportEntries.map(({ entry: e, archived }) => [
      e.date,
      TYPES.find((t) => t.id === e.type)?.label ?? e.type,
      CARDIO_SPORT_RU[sanitizeCardioSport(e.sport)],
      e.durationMin,
      e.distanceKm ?? '',
      cardioPaceOrSpeed(e.sport, e.distanceKm, e.durationMin) ?? '',
      e.calories ?? '',
      e.avgHr ?? '',
      e.rpe ?? '',
      legDayDates.has(e.date) ? 'да' : '',
      e.notes ?? '',
      e.completed ? 'да' : 'нет',
      archived ? 'да' : 'нет',
    ]);
    const csv = buildCsv([head, ...body]);
    // АПК: `&lt;a download&gt;` в WebView не сохраняет — Documents + Share.
    void saveCsvApk(`cardio-${todayIso()}.csv`, csv)
      .then((r) =>
        flashMsg(
          r === 'failed' ? pick(locale, 'CSV не сохранён', 'CSV not saved') : `${shareOutcomeText(r, locale)} CSV`,
          // Как в исходной маршрутизации по префиксам: saved → success, shared/copied → info, failed → error.
          r === 'failed' ? 'error' : r === 'saved' ? 'success' : 'info',
        ),
      )
      .catch(() => flashMsg(pick(locale, 'CSV не сохранён', 'CSV not saved'), 'error'));
  };

  const printPdf = () => {
    const typeLabel = (id: CardioType) => TYPES.find((t) => t.id === id)?.label ?? id;
    const rows = exportEntries
      .map(({ entry: e, archived }) => {
        const pace = cardioPaceOrSpeed(e.sport, e.distanceKm, e.durationMin);
        return (
          `<tr><td>${escapeHtml(e.date)}</td><td>${escapeHtml(typeLabel(e.type))}</td>` +
          `<td>${escapeHtml(CARDIO_SPORT_RU[sanitizeCardioSport(e.sport)])}</td><td>${escapeHtml(e.durationMin)}</td>` +
          `<td>${escapeHtml(e.distanceKm ?? '')}</td><td>${escapeHtml(pace ?? '')}</td>` +
          `<td>${escapeHtml(e.calories ?? '')}</td><td>${escapeHtml(e.avgHr ?? '')}</td>` +
          `<td>${escapeHtml(e.rpe ?? '')}</td><td>${legDayDates.has(e.date) ? 'да' : ''}</td>` +
          `<td>${escapeHtml(e.notes ?? '')}</td><td>${archived ? 'да' : 'нет'}</td></tr>`
        );
      })
      .join('');
    const archiveNote =
      archiveEntries.length > 0
        ? `<p>В таблицу включены записи архива кардио: ${archiveEntries.length} (старше лимита ${CARDIO_LOG_CAP}).</p>`
        : '';
    const html = `<!doctype html>
<meta charset="utf-8">
<title>Кардио-дневник</title>
<style>
  /* Печать/PDF — отдельный светлый документ без CSS-переменных темы: тёмно-зелёный для контраста на белом. */
  body { font-family: 'Segoe UI', Arial, sans-serif; margin: 20px; color: #333; }
  h1 { color: #15803d; border-bottom: 2px solid #15803d; padding-bottom: 8px; }
  .summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; margin: 12px 0; }
  .card { padding: 8px 12px; border-radius: 6px; border-left: 4px solid #15803d; background: #f0fdf4; }
  table { width: 100%; border-collapse: collapse; margin: 12px 0; }
  th { background: #15803d; color: #fff; padding: 6px; }
  td { padding: 6px; border-bottom: 1px solid #e5e7eb; }
  @media print { body { margin: 0; } }
</style>
<h1>Кардио-дневник</h1>
<div class="summary">
  <div class="card"><b>7 дней</b><br>${stats7.sessions} сесс · ${stats7.minutes} мин${stats7.km > 0 ? ` · ${stats7.km} км` : ''}${stats7.avgPace ? ` · ${escapeHtml(stats7.avgPace)}` : ''}${stats7.kcal > 0 ? ` · ${stats7.kcal} ккал` : ''}</div>
  <div class="card"><b>28 дней</b><br>${stats28.sessions} сесс · ${stats28.minutes} мин${stats28.km > 0 ? ` · ${stats28.km} км` : ''}${stats28.avgPace ? ` · ${escapeHtml(stats28.avgPace)}` : ''}${stats28.kcal > 0 ? ` · ${stats28.kcal} ккал` : ''}</div>
  <div class="card"><b>Всего</b><br>${doneSessions} сесс · ${totalMinutes} мин</div>
</div>
${archiveNote}
<table>
  <tr><th>Дата</th><th>Тип</th><th>Дисциплина</th><th>Минуты</th><th>Км</th><th>Темп/скорость</th><th>Ккал</th><th>ЧСС ср.</th><th>RPE</th><th>День ног</th><th>Заметка</th><th>Архив</th></tr>
  ${rows}
</table>`;
    // АПК: window.open().print() заблокирован в WebView — html в файл + Share.
    void printHtmlApk(html, `cardio-${todayIso()}.html`)
      .then((r) => {
        if (r === 'failed') flashMsg('Печать недоступна', 'error');
        else if (isNativeApp()) toastStore.success('HTML-отчёт сохранён');
        else toastStore.success('Отчёт открыт для печати');
      })
      .catch(() => flashMsg('Печать недоступна', 'error'));
  };

  const totalMinutes = log.reduce((s, e) => s + e.durationMin, 0);
  const doneSessions = log.filter((e) => e.completed).length;

  if (open === false) return null;

  return (
    <div
      ref={rootRef}
      className="cardio-window diary-scrollbar"
      role="dialog"
      aria-modal="true"
      aria-label={L('Кардио-дневник')}
      tabIndex={-1}
      style={{
        ...diaryShell(ACCENT),
        background: `radial-gradient(1000px 560px at 14% -12%, ${withAlpha(ACCENT, '24')}, transparent 64%), radial-gradient(760px 460px at 100% -6%, ${withAlpha(ACCENT, '14')}, transparent 58%), radial-gradient(900px 520px at 50% 118%, rgba(255,255,255,0.04), transparent 62%), #08080a`,
      }}
    >
      <style>{`
        .cardio-window button { font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', sans-serif; }
        .cardio-window::-webkit-scrollbar { width: 10px; height: 10px; }
        .cardio-window::-webkit-scrollbar-track { background: transparent; }
        .cardio-window::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.12); border-radius: 999px; border: 2px solid transparent; background-clip: content-box; }
        .cardio-window::-webkit-scrollbar-thumb:hover { background: ${withAlpha(ACCENT, '61')}; background-clip: content-box; }
        .diary-card { transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease; }
        .diary-card:hover { transform: translateY(-1px); box-shadow: 0 12px 32px rgba(0,0,0,0.32), inset 0 1px 0 rgba(255,255,255,0.06); }
      `}</style>
      <DiaryHeader
        accent={ACCENT}
        title={
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <NativeIcon name="activity" size={18} /> {L('Кардио-дневник')}
          </span>
        }
        count={log.length}
        countLabel="сессий"
        onClose={onClose}
        onAdd={add}
        addLabel="+ Записать сессию"
        onToday={() => {
          setDate(todayIso());
          setEditingId(null);
          scrollToTop();
        }}
        todayLabel="Сегодня"
        exportActions={[
          { label: 'CSV-файл', onClick: exportCsv },
          { label: isNativeApp() ? 'Печать / HTML' : 'Печать / PDF', onClick: printPdf },
          { label: 'Архив', onClick: () => setShowArchive((v: boolean) => !v), expanded: showArchive },
          {
            label: 'Очистить дневник',
            danger: true,
            onClick: () => {
              const totalToClear = log.length + archiveEntries.length;
              if (!totalToClear) {
                flashMsg('Дневник уже пуст', 'error');
                return;
              }
              // АПК: app-style диалог. Действие транзакционное (live + архив)
              // и отменяемое — раньше удаляли по одной записи в цикле.
              void confirm({
                title: 'Очистить кардио-дневник?',
                message: `Будет удалено ${totalToClear} ${totalToClear === 1 ? 'запись' : 'записей'} (включая архив: ${archiveEntries.length}). Действие можно отменить кнопкой «↩».`,
                confirmLabel: 'Очистить',
                danger: true,
              }).then((ok) => {
                if (!ok) return;
                const snapshot = snapshotCardioStorage();
                // Одна транзакция: live и архив чистятся атомарно (replaceCardioLog([])).
                const cleared = replaceCardioLog([]);
                if (!cleared) {
                  flashMsg('Не удалось очистить дневник: недостаточно места на устройстве', 'error');
                  return;
                }
                setUndo(snapshot);
                reload();
                flashMsg('Дневник очищен (можно отменить)', 'success');
              });
            },
          },
        ]}
        badge={
          adherence ? (
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                color: ACCENT,
                background: withAlpha(ACCENT, '14'),
                border: `1px solid ${withAlpha(ACCENT, '30')}`,
                borderRadius: 999,
                padding: '3px 10px',
                letterSpacing: '0.2px',
              }}
            >
              {adherence.cycle.name}: {adherence.doneSessions}/{adherence.plannedSessions} · нед {adherence.week}
            </span>
          ) : undefined
        }
        undoActive={!!undo}
        onUndo={restoreUndo}
        undoLabel="↩ Отменить запись"
      />
      <div style={{ ...pageMain, paddingBottom: 72 }}>
        {showArchive && (
          <section
            ref={archivePanelRef}
            id="cardio-archive-panel"
            aria-label={L('Архив кардио')}
            data-cardio-archive-count={archiveEntries.length}
            tabIndex={-1}
            style={{ ...glassCard, padding: 16, marginBottom: 12, borderColor: withAlpha(ACCENT, '59') }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
              <h3 style={{ margin: 0, fontSize: 14.5, fontWeight: 800, letterSpacing: '-0.2px' }}>
                {pick(locale, 'Архив кардио', 'Cardio archive')}
              </h3>
              <span style={{ fontSize: 12, color: colors.textMuted }}>
                {pick(
                  locale,
                  `В архиве: ${archiveEntries.length} ${ruCount(archiveEntries.length, RU_SESSIONS)} (старше лимита ${CARDIO_LOG_CAP})`,
                  `In archive: ${archiveEntries.length} (older than limit ${CARDIO_LOG_CAP})`,
                )}
              </span>
              <div style={{ flex: 1, minWidth: 8 }} />
              <button
                type="button"
                style={{ ...btnBase(ACCENT), minHeight: 44, minWidth: 44, padding: '8px 12px' }}
                onClick={() => setShowArchive(false)}
                aria-label={L('Закрыть архив кардио')}
              >
                {L('✕ Закрыть')}
              </button>
            </div>
            {archiveEntries.length === 0 ? (
              <div
                role="status"
                data-archive="empty"
                style={{ color: colors.textMuted, fontSize: 12.5, lineHeight: 1.5 }}
              >
                {pick(
                  locale,
                  `Архив пуст — записи старше лимита ${CARDIO_LOG_CAP} сессий появятся здесь`,
                  `Archive is empty — entries older than the limit of ${CARDIO_LOG_CAP} sessions will appear here`,
                )}
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table
                  aria-label={L('Записи архива кардио')}
                  style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}
                >
                  <thead>
                    <tr>
                      {['Дата', 'Тип', 'Минуты', 'Км', 'Заметки'].map((title) => (
                        <th
                          key={title}
                          style={{
                            textAlign: 'left',
                            padding: 8,
                            color: colors.textMuted,
                            borderBottom: `1px solid ${colors.border}`,
                          }}
                        >
                          {L(title)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {archiveEntries.map((e, index) => (
                      <tr key={e.id || `${e.date}-${e.type}-${e.durationMin}-${index}`}>
                        <td data-label="Дата" style={{ padding: 8, whiteSpace: 'nowrap' }}>
                          {locale === 'en' ? formatProfileDate(e.date, 'en') || e.date : e.date}
                        </td>
                        <td data-label="Тип" style={{ padding: 8 }}>
                          {TYPES.find((t) => t.id === e.type)?.label ?? e.type}
                        </td>
                        <td data-label="Минуты" style={{ padding: 8 }}>
                          {e.durationMin} {locale === 'en' ? 'min' : 'мин'}
                        </td>
                        <td data-label="Км" style={{ padding: 8 }}>
                          {e.distanceKm != null && e.distanceKm > 0
                            ? `${e.distanceKm} ${locale === 'en' ? 'km' : 'км'}`
                            : '—'}
                        </td>
                        <td data-label="Заметки" style={{ padding: 8 }}>
                          {e.notes || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
        {weekHint && (
          <div
            style={{
              fontSize: 12.5,
              fontWeight: 600,
              lineHeight: 1.55,
              color: 'var(--text-secondary, rgba(248,250,252,0.82))',
              background: 'var(--surface-1, #12161d)',
              border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
              borderRadius: 'var(--ath-radius, 14px)',
              padding: '12px 14px',
              marginTop: 12,
              marginBottom: 12,
            }}
          >
            <NativeIcon name={HINT_ICON[weekHint.kind] ?? 'info'} size={15} />{' '}
            {pick(locale, `Нед ${weekHint.week}:`, `Wk ${weekHint.week}:`)} {weekHint.text}
          </div>
        )}

        {adherence && (
          <div className="diary-card" style={{ ...heroCard(ACCENT), padding: 16, marginBottom: 12 }}>
            <div
              style={{
                fontSize: 11,
                fontWeight: 800,
                color: '#fff',
                textTransform: 'uppercase',
                letterSpacing: '0.8px',
                marginBottom: 8,
              }}
            >
              {pick(
                locale,
                `Активный цикл — план vs факт · нед ${adherence.week}`,
                `Active cycle — plan vs actual · wk ${adherence.week}`,
              )}
            </div>
            <div
              style={{
                fontSize: 20,
                fontWeight: 800,
                color: '#fff',
                letterSpacing: '-0.4px',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {adherence.doneSessions}/{adherence.plannedSessions} сессий · {adherence.doneMinutes}/
              {adherence.plannedMinutes} мин{' '}
              <span style={{ fontWeight: 800, color: ACCENT, fontSize: 15 }}>· {adherence.pctMinutes}%</span>
            </div>
            <div
              style={{
                height: 8,
                borderRadius: 999,
                background: 'rgba(255,255,255,0.08)',
                overflow: 'hidden',
                marginTop: 10,
                boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.3)',
              }}
            >
              <div
                style={{
                  height: '100%',
                  width: `${Math.max(6, Math.min(100, adherence.pctMinutes))}%`,
                  background: `linear-gradient(90deg, ${withAlpha(ACCENT, '99')}, ${ACCENT})`,
                  borderRadius: 999,
                  boxShadow: `0 0 12px ${withAlpha(ACCENT, '66')}`,
                  transition: 'width 0.4s ease',
                }}
              />
            </div>
            <div
              style={{
                fontSize: 11.5,
                color: 'rgba(255,255,255,0.6)',
                marginTop: 8,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              Фаза: {adherence.weekPhase ? CARDIO_PHASE_LABELS[adherence.weekPhase] : '—'} · прогресс цикла{' '}
              {Math.round((adherence.week / adherence.cycle.totalWeeks) * 100)}%
            </div>
          </div>
        )}
        {hrCompliance && hrCompliance.checks.length > 0 && hrCompliance.advice && (
          <div
            style={{
              ...glassCard,
              padding: 15,
              marginBottom: 12,
              borderColor: withAlpha(ACCENT, '66'),
              boxShadow: `0 10px 28px rgba(0,0,0,0.3), 0 0 0 1px ${withAlpha(ACCENT, '14')}`,
            }}
          >
            <div style={{ ...labelStyle, marginBottom: 7, fontSize: 12 }}>
              Пульс по факту (28д, n={hrCompliance.checks.length}, в зоне {hrCompliance.inZonePct}%)
            </div>
            <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.8)', lineHeight: 1.55 }}>
              {hrCompliance.advice}
            </div>
            <div
              style={{
                fontSize: 11.5,
                color: 'rgba(255,255,255,0.6)',
                marginTop: 7,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              Среднее отклонение:{' '}
              {hrCompliance.avgDelta != null
                ? `${hrCompliance.avgDelta > 0 ? '+' : ''}${hrCompliance.avgDelta} уд`
                : '—'}
            </div>
          </div>
        )}

        {/* Статистика — премиум */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))',
            gap: 10,
            marginBottom: 14,
          }}
        >
          {[
            {
              label: '7 дней',
              val: `${stats7.sessions} сесс.`,
              sub: `${stats7.minutes} мин${stats7.km > 0 ? ` · ${stats7.km} км` : ''}${stats7.avgPace ? ` · ${stats7.avgPace}` : ''}${stats7.kcal > 0 ? ` · ${stats7.kcal} ккал` : ''}${stats7.avgRpe != null ? ` · RPE ${stats7.avgRpe}` : ''}${stats7.avgHr != null ? ` · ЧСС ${stats7.avgHr}` : ''}`,
            },
            {
              label: '28 дней',
              val: `${stats28.sessions} сесс.`,
              sub: `${stats28.minutes} мин${stats28.km > 0 ? ` · ${stats28.km} км` : ''}${stats28.avgPace ? ` · ${stats28.avgPace}` : ''}${stats28.kcal > 0 ? ` · ${stats28.kcal} ккал` : ''}`,
            },
            { label: 'Всего', val: `${doneSessions} сесс.`, sub: `${totalMinutes} мин` },
          ].map((c) => (
            <div
              key={c.label}
              className="diary-card"
              style={{
                ...statCard,
                background: `linear-gradient(135deg, ${withAlpha(ACCENT, '15')}, transparent 68%), rgba(24,24,30,0.8)`,
                borderLeft: `2px solid ${withAlpha(ACCENT, '88')}`,
                position: 'relative',
                overflow: 'hidden',
              }}
            >
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: `radial-gradient(420px 90px at 14% 0%, ${withAlpha(ACCENT, '14')}, transparent 62%)`,
                  pointerEvents: 'none',
                }}
              />
              <div style={{ ...labelStyle, position: 'relative', color: 'rgba(255,255,255,0.55)', fontWeight: 800 }}>
                {c.label}
              </div>
              <strong
                style={{
                  fontSize: 22,
                  color: '#fff',
                  position: 'relative',
                  letterSpacing: '-0.3px',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {c.val}
              </strong>
              <div
                style={{
                  fontSize: 11.5,
                  color: 'rgba(255,255,255,0.6)',
                  position: 'relative',
                  marginTop: 3,
                  lineHeight: 1.45,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {c.sub}
              </div>
            </div>
          ))}
        </div>

        {weeklyHistogram.length > 0 &&
          (() => {
            const maxMean = Math.max(...weeklyHistogram.map((x) => x.mean), 1);
            return (
              <div style={{ ...glassCard, padding: 15, marginBottom: 12 }}>
                <div style={{ ...labelStyle, marginBottom: 9, fontSize: 12 }}>Недельная гистограмма (мин/нед)</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                  {weeklyHistogram.slice(-8).map((w) => (
                    <div
                      key={w.weekStart}
                      title={`${w.weekStart}: ${w.mean.toFixed(0)} мин, ${w.count} сесс`}
                      style={{
                        flex: '1 1 84px',
                        textAlign: 'center',
                        padding: '8px 5px',
                        borderRadius: 12,
                        background: 'rgba(255,255,255,0.04)',
                        border: '1px solid rgba(255,255,255,0.08)',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'flex-end',
                        minHeight: 68,
                      }}
                    >
                      <div
                        style={{
                          height: `${Math.max(8, (w.mean / maxMean) * 30)}px`,
                          background: `linear-gradient(180deg, ${withAlpha(ACCENT, 'cc')}, ${ACCENT})`,
                          borderRadius: 5,
                          marginBottom: 5,
                          opacity: 0.92,
                        }}
                      />
                      <div
                        style={{ fontSize: 10.5, color: 'rgba(255,255,255,0.55)', fontVariantNumeric: 'tabular-nums' }}
                      >
                        {w.weekStart.slice(5)}
                      </div>
                      <div style={{ fontSize: 15, fontWeight: 800, color: '#fff', fontVariantNumeric: 'tabular-nums' }}>
                        {w.mean.toFixed(0)}
                      </div>
                      <div
                        style={{ fontSize: 10.5, color: 'rgba(255,255,255,0.55)', fontVariantNumeric: 'tabular-nums' }}
                      >
                        {w.count} сесс
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}
        {(distribution || streak.current > 0) && (
          <div style={{ ...glassCard, padding: 12, marginBottom: 12, display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {distribution && (
              <div style={{ flex: '1 1 140px' }}>
                <div style={labelStyle}>Распределение (мин)</div>
                <div style={{ fontSize: 12, color: colors.textMuted }}>
                  ср {distribution.mean.toFixed(0)} · мед {distribution.median.toFixed(0)} · σ{' '}
                  {distribution.stdDev.toFixed(1)}
                </div>
                <div style={{ fontSize: 11, color: colors.textMuted }}>
                  мин {distribution.min} · макс {distribution.max}
                </div>
              </div>
            )}
            <div style={{ flex: '1 1 100px' }}>
              <div style={labelStyle}>Серия</div>
              <div style={{ fontSize: 14, fontWeight: 700, color: streak.current >= 3 ? ACCENT : colors.textMuted }}>
                {streak.current} дн. подряд
              </div>
              <div style={{ fontSize: 11, color: colors.textMuted }}>
                лучшая {streak.best} · всего {streak.totalDays}д
              </div>
            </div>
            {extremes && extremes.min && extremes.max && (
              <div style={{ flex: '1 1 140px' }}>
                <div style={labelStyle}>Экстремумы</div>
                <div style={{ fontSize: 11, color: colors.textMuted }}>
                  мин {extremes.min.value} ({extremes.min.date.slice(5)})
                </div>
                <div style={{ fontSize: 11, color: colors.textMuted }}>
                  макс {extremes.max.value} ({extremes.max.date.slice(5)})
                </div>
              </div>
            )}
          </div>
        )}

        {/* Форма записи — премиум */}
        <div
          className="diary-card"
          style={{
            ...glassCard,
            padding: 15,
            marginBottom: 14,
            border: `1px solid ${withAlpha(ACCENT, '22')}`,
            background: `linear-gradient(135deg, ${withAlpha(ACCENT, '0f')}, transparent 68%), rgba(28,28,32,0.74)`,
          }}
        >
          <div style={{ ...sectionTitle, color: ACCENT, marginBottom: 10 }}>{L('Записать сессию')}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
            <label style={{ display: 'block' }}>
              <span style={labelStyle}>{L('Дата')}</span>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                style={inputStyle}
                aria-label={L('Дата сессии')}
              />
            </label>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', paddingBottom: 6 }}>
              {TYPES.map((t) => (
                <button
                  key={t.id}
                  style={
                    type === t.id
                      ? { ...chipActive(ACCENT), color: t.color, borderColor: withAlpha(t.color, '88') }
                      : chip(ACCENT)
                  }
                  onClick={() => setType(t.id)}
                  aria-label={pick(locale, `Тип: ${t.label}`, `Type: ${t.label}`)}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div
              style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', paddingBottom: 6 }}
              data-cardio="diary-sport"
            >
              <span style={{ fontSize: 10, color: '#fff' }}>{L('Дисциплина:')}</span>
              {CARDIO_SPORTS.map((s) => (
                <button
                  key={s}
                  data-sport={s}
                  style={sport === s ? chipActive(ACCENT) : chip(ACCENT)}
                  onClick={() => setSport(s)}
                  aria-pressed={sport === s}
                  aria-label={pick(locale, `Дисциплина: ${CARDIO_SPORT_RU[s]}`, `Discipline: ${CARDIO_SPORT_RU[s]}`)}
                >
                  {CARDIO_SPORT_RU[s]}
                </button>
              ))}
            </div>
            <label style={{ display: 'block' }}>
              <span style={labelStyle}>{L('Минуты')}</span>
              <input
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
                inputMode="numeric"
                style={{ ...inputStyle, width: 70, borderColor: warnings.minutes ? '#f87171' : undefined }}
                aria-label={L('Минуты сессии')}
              />
            </label>
            <label style={{ display: 'block' }}>
              <span style={labelStyle}>{L('ЧСС ср.')}</span>
              <input
                value={hr}
                onChange={(e) => setHr(e.target.value)}
                inputMode="numeric"
                style={{ ...inputStyle, width: 70, borderColor: warnings.hr ? '#f87171' : undefined }}
                aria-label={L('ЧСС сессии')}
              />
            </label>
            <label style={{ display: 'block' }}>
              <span style={labelStyle}>RPE 1-10</span>
              <input
                value={rpe}
                onChange={(e) => setRpe(e.target.value)}
                inputMode="numeric"
                style={{ ...inputStyle, width: 70, borderColor: warnings.rpe ? '#f87171' : undefined }}
                aria-label={L('RPE сессии')}
              />
            </label>
            <label style={{ display: 'block' }}>
              <span style={labelStyle}>{L('км')}</span>
              <input
                value={km}
                onChange={(e) => setKm(e.target.value)}
                inputMode="decimal"
                style={{ ...inputStyle, width: 70, borderColor: warnings.km ? '#f87171' : undefined }}
                aria-label={L('Км сессии')}
                title={L('Дистанция (для бега/езды)')}
              />
            </label>
            <label style={{ display: 'block' }}>
              <span style={labelStyle}>{L('Подходов')}</span>
              <input
                value={intPlanned}
                onChange={(e) => setIntPlanned(e.target.value)}
                inputMode="numeric"
                style={{ ...inputStyle, width: 70 }}
                aria-label={L('Подходов план')}
                title={L('Сколько отрезков было в плане (если записываете без таймера)')}
              />
            </label>
            <label style={{ display: 'block' }}>
              <span style={labelStyle}>{L('Сделано')}</span>
              <input
                value={intDone}
                onChange={(e) => setIntDone(e.target.value)}
                inputMode="numeric"
                style={{ ...inputStyle, width: 70 }}
                aria-label={L('Подходов сделано')}
                title={L('Сколько отрезков выполнено; пусто = все по плану')}
              />
            </label>
            <label style={{ display: 'block', flex: '1 1 180px', minWidth: 160 }}>
              <span style={labelStyle}>{L('Заметка')}</span>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={L('Самочувствие, погода, интервалы…')}
                style={{ ...inputStyle, width: '100%' }}
                aria-label={L('Заметка сессии')}
                maxLength={300}
              />
            </label>
            <button
              style={{ ...btnPrimary(ACCENT), display: 'inline-flex', alignItems: 'center', gap: 6 }}
              onClick={add}
            >
              <NativeIcon name="check" size={13} />
              {editingId ? L('Обновить') : L('Записать')}
            </button>
            {editingId && (
              <button
                style={{ ...btnBase(ACCENT), background: 'rgba(255,255,255,0.06)' }}
                onClick={() => {
                  setEditingId(null);
                  setNotes('');
                  setIntPlanned('');
                  setIntDone('');
                }}
              >
                {L('✕ Отмена')}
              </button>
            )}
          </div>
          {Object.keys(warnings).length > 0 && (
            <div
              role="alert"
              style={{
                marginTop: 10,
                padding: '11px 14px',
                borderRadius: 14,
                background: 'linear-gradient(135deg, rgba(248,113,113,0.15), rgba(248,113,113,0.05))',
                border: '1px solid rgba(248,113,113,0.35)',
                color: '#fecaca',
                fontSize: 12.5,
                lineHeight: 1.55,
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06)',
              }}
            >
              {Object.entries(warnings).map(([k, v]) => (
                <div key={k}>{v}</div>
              ))}
            </div>
          )}
          {todayLegDay?.isLegDay && (
            <div
              role="status"
              style={{
                marginTop: 10,
                padding: '11px 14px',
                borderRadius: 14,
                background: 'linear-gradient(135deg, rgba(245,158,11,0.15), rgba(245,158,11,0.05))',
                border: '1px solid rgba(245,158,11,0.35)',
                color: '#fde68a',
                fontSize: 12.5,
                lineHeight: 1.55,
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06)',
              }}
            >
              Сегодня день тяжёлых ног — интенсивное кардио лучше перенести (recovery — можно)
            </div>
          )}
        </div>

        {/* Импорт с часов — Apple / Huawei / Samsung / Garmin / Polar / Xiaomi */}
        <div
          className="diary-card"
          style={{
            ...glassCard,
            padding: 16,
            marginBottom: 14,
            border: `1px solid ${withAlpha(ACCENT, '22')}`,
            background: `linear-gradient(135deg, ${withAlpha(ACCENT, '0d')}, transparent 70%), rgba(24,24,30,0.8)`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
            <div style={{ ...sectionTitle, color: '#fff', marginBottom: 0 }}>{L('Импорт с часов')}</div>
            <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.55)' }}>
              Apple Watch · Huawei · Samsung · Garmin · Polar · Suunto · Fitbit · Xiaomi
            </span>
            <span
              style={{
                marginLeft: 'auto',
                fontSize: 11,
                color: 'rgba(255,255,255,0.45)',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              CSV · TCX · GPX · Apple export.xml · JSON · FIT
            </span>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              ref={importInputRef}
              type="file"
              accept=".csv,.tcx,.gpx,.xml,.json,.fit,.zip,text/csv,application/json,application/xml,text/xml,application/gpx+xml,application/zip,application/octet-stream"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleImportFile(f);
              }}
            />
            <button style={btnPrimary(ACCENT)} disabled={importBusy} onClick={() => importInputRef.current?.click()}>
              {importBusy ? 'Чтение…' : 'Выбрать файл'}
            </button>
            <button style={btnBase(ACCENT)} onClick={() => setShowImportHelp((v) => !v)}>
              {showImportHelp ? L('Скрыть справку') : `${L('Как экспортировать')}`}
            </button>
            {importPreview && importPreview.entries.length > 0 && (
              <button
                style={{ ...btnBase(ACCENT), background: ACCENT, color: '#07130e', fontWeight: 800 }}
                onClick={confirmImport}
              >
                Импортировать: {ruCount(importPreview.entries.length, RU_TRAININGS)}
              </button>
            )}
            {importPreview && (
              <button style={btnBase(ACCENT)} onClick={() => setImportPreview(null)}>
                ✕ Очистить превью
              </button>
            )}
          </div>
          {importPreview && (
            <div
              style={{
                marginTop: 12,
                padding: 13,
                borderRadius: 14,
                background: importPreview.entries.length ? withAlpha(ACCENT, '17') : 'rgba(239,68,68,0.09)',
                border: `1px solid ${importPreview.entries.length ? withAlpha(ACCENT, '47') : 'rgba(239,68,68,0.28)'}`,
              }}
            >
              <div
                style={{
                  fontSize: 12.5,
                  fontWeight: 800,
                  color: importPreview.entries.length ? ACCENT : '#f87171',
                  marginBottom: 7,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {importPreview.fileName} → {importPreview.format} · найдено{' '}
                {ruCount(importPreview.entries.length, RU_TRAININGS)}
              </div>
              {importPreview.warnings.length > 0 && (
                <div style={{ fontSize: 11.5, color: '#fbbf24', marginBottom: 7, lineHeight: 1.5 }}>
                  {importPreview.warnings.slice(0, 4).map((w, i) => (
                    <div key={i}>{w}</div>
                  ))}
                  {importPreview.warnings.length > 4 && <div>… и ещё {importPreview.warnings.length - 4}</div>}
                </div>
              )}
              {importPreview.entries.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 220, overflowY: 'auto' }}>
                  {importPreview.entries.slice(0, 5).map((e) => (
                    <div
                      key={e.id}
                      style={{
                        display: 'flex',
                        gap: 8,
                        fontSize: 12.5,
                        padding: '9px 12px',
                        borderRadius: 14,
                        background: 'rgba(255,255,255,0.04)',
                        border: '1px solid rgba(255,255,255,0.07)',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      <span style={{ color: 'rgba(255,255,255,0.6)' }}>{e.date}</span>
                      <span style={{ fontWeight: 800, color: '#fff' }}>
                        {TYPES.find((t) => t.id === e.type)?.label || e.type}
                      </span>
                      <span>{e.durationMin} мин</span>
                      {e.distanceKm && <span>{e.distanceKm} км</span>}
                      {e.avgHr && <span>{e.avgHr} уд</span>}
                      {e.calories && <span>{e.calories} ккал</span>}
                      {e.notes && (
                        <span
                          style={{
                            color: 'rgba(255,255,255,0.55)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            maxWidth: 120,
                          }}
                        >
                          {e.notes}
                        </span>
                      )}
                    </div>
                  ))}
                  {importPreview.entries.length > 5 && (
                    <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.6)' }}>
                      … и ещё {ruCount(importPreview.entries.length - 5, RU_TRAININGS)}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
          {showImportHelp && (
            <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
              {CARDIO_IMPORT_INSTRUCTIONS.map((b) => (
                <details
                  key={b.brand}
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    background: 'rgba(255,255,255,0.04)',
                    border: '1px solid rgba(255,255,255,0.06)',
                  }}
                >
                  <summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: 13, color: ACCENT }}>
                    {b.brand} — {b.formats.join(', ')}
                  </summary>
                  <ul
                    style={{
                      margin: '8px 0 0',
                      paddingLeft: 18,
                      fontSize: 12,
                      color: colors.textMuted,
                      lineHeight: 1.5,
                    }}
                  >
                    {b.steps.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </details>
              ))}
              <div
                style={{
                  fontSize: 11.5,
                  color: 'rgba(255,255,255,0.6)',
                  padding: '10px 12px',
                  borderRadius: 12,
                  background: 'rgba(96,165,250,0.09)',
                  border: '1px solid rgba(96,165,250,0.22)',
                  lineHeight: 1.55,
                }}
              >
                CSV — самый надёжный: экспортируйте таблицу из приложения часов (Huawei Health / Samsung Health / Fitbit
                / Zepp) и загрузите её. TCX/GPX — для треков с GPS, Apple export.xml — весь архив Здоровья.
              </div>
            </div>
          )}
        </div>

        {/* Журнал — фильтры как в остальных дневниках */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
          {(['all', '7', '30', '90'] as const).map((r) => (
            <button
              key={r}
              style={range === r ? chipActive(ACCENT) : chip(ACCENT)}
              onClick={() => {
                setRange(r);
                setPage(1);
              }}
            >
              {r === 'all' ? L('Всё') : pick(locale, `${r}д`, `${r}d`)}
            </button>
          ))}
          <div style={{ flex: 1 }} />
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
            <input
              style={{ ...inputStyle, width: 180, fontSize: 16, minHeight: 44, paddingRight: query ? 48 : undefined }}
              placeholder={L('Поиск')}
              aria-label={L('Поиск по кардио-журналу')}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
            />
            {query && (
              <button
                onClick={() => {
                  setQuery('');
                  setPage(1);
                }}
                aria-label={L('Очистить поиск')}
                style={{
                  position: 'absolute',
                  right: 0,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'rgba(255,255,255,0.08)',
                  border: '1px solid rgba(255,255,255,0.12)',
                  borderRadius: 10,
                  color: colors.textMuted,
                  cursor: 'pointer',
                  width: 44,
                  height: 44,
                  minWidth: 44,
                  minHeight: 44,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 13,
                }}
              >
                ✕
              </button>
            )}
          </div>
        </div>
        <div className="diary-card" style={{ ...glassCard, padding: 16 }}>
          <div style={{ ...sectionTitle, marginBottom: 12, fontSize: 12 }}>
            {pick(locale, 'Журнал', 'Journal')}{' '}
            <span style={{ color: ACCENT, fontWeight: 800 }}>{filteredLog.length}</span>
            <span style={{ color: 'rgba(255,255,255,0.4)', fontWeight: 600 }}>/{log.length}</span>
          </div>
          {filteredLog.length === 0 && (
            <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.6)', padding: '14px 4px' }}>
              {log.length === 0 ? L('Пока пусто — запишите первую кардио-сессию.') : L('Нет записей по фильтру.')}
            </div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {pageItems.map((e) => {
              const t = TYPES.find((x) => x.id === e.type);
              return (
                <div
                  key={e.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 14,
                    background: 'linear-gradient(180deg, rgba(255,255,255,0.045), rgba(255,255,255,0.015))',
                    border: '1px solid rgba(255,255,255,0.08)',
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.04)',
                    flexWrap: 'wrap',
                  }}
                >
                  <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)', fontVariantNumeric: 'tabular-nums' }}>
                    {locale === 'en' ? formatProfileDate(e.date, 'en') || e.date : e.date}
                  </span>
                  <span style={{ fontSize: 13, fontWeight: 800, color: '#fff' }}>{t?.label ?? e.type}</span>
                  <span style={{ fontSize: 12.5, color: '#fff', fontVariantNumeric: 'tabular-nums' }}>
                    {e.durationMin} {locale === 'en' ? 'min' : 'мин'}
                  </span>
                  {e.calories != null && e.calories > 0 && (
                    <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)', fontVariantNumeric: 'tabular-nums' }}>
                      {e.calories} {locale === 'en' ? 'kcal' : 'ккал'}
                    </span>
                  )}
                  {e.distanceKm != null && e.distanceKm > 0 && (
                    <>
                      <span
                        style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)', fontVariantNumeric: 'tabular-nums' }}
                      >
                        {e.distanceKm} {locale === 'en' ? 'km' : 'км'}
                      </span>
                      <span
                        style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)', fontVariantNumeric: 'tabular-nums' }}
                      >
                        {cardioPaceOrSpeed(e.sport, e.distanceKm, e.durationMin)}
                      </span>
                    </>
                  )}
                  {e.avgHr != null && (
                    <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)', fontVariantNumeric: 'tabular-nums' }}>
                      {e.avgHr} уд
                    </span>
                  )}
                  {e.rpe != null && (
                    <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)', fontVariantNumeric: 'tabular-nums' }}>
                      RPE {e.rpe}
                    </span>
                  )}
                  {e.notes && (
                    <span
                      style={{
                        fontSize: 11.5,
                        color: 'rgba(255,255,255,0.55)',
                        maxWidth: 140,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                      title={e.notes}
                    >
                      {e.notes}
                    </span>
                  )}
                  {!e.completed && (
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 800,
                        color: '#fbbf24',
                        background: 'rgba(245,158,11,0.14)',
                        border: '1px solid rgba(245,158,11,0.3)',
                        padding: '3px 9px',
                        borderRadius: 999,
                      }}
                    >
                      {L('пропущена')}
                    </span>
                  )}
                  <span style={{ flex: 1 }} />
                  <button
                    onClick={() => startEdit(e)}
                    aria-label={pick(locale, `Редактировать ${e.date}`, `Edit ${e.date}`)}
                    style={{
                      ...btnBase(ACCENT),
                      minHeight: 44,
                      minWidth: 44,
                      padding: '10px 12px',
                      color: '#fff',
                      borderColor: 'rgba(245,158,11,0.4)',
                    }}
                  >
                    <NativeIcon name="edit" size={15} />
                  </button>
                  <button
                    onClick={() => {
                      if (editingId === e.id) setEditingId(null);
                      remove(e.id);
                    }}
                    aria-label={pick(locale, `Удалить ${e.date}`, `Delete ${e.date}`)}
                    style={{
                      ...btnBase(ACCENT),
                      minHeight: 44,
                      minWidth: 44,
                      padding: '10px 12px',
                      color: '#fca5a5',
                      borderColor: 'rgba(239,68,68,0.35)',
                    }}
                  >
                    ✕
                  </button>
                </div>
              );
            })}
          </div>
          {totalPages > 1 && (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'center', marginTop: 10 }}>
              <button
                style={btnBase(ACCENT)}
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                ←
              </button>
              <span style={{ fontSize: 12, color: colors.textMuted }}>
                {safePage} / {totalPages} · {filteredLog.length} {locale === 'en' ? 'rec.' : 'зап.'}
              </span>
              <button
                style={btnBase(ACCENT)}
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                →
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/** Кардио-дневник с app-style подтверждениями (АПК: не window.confirm). */
export const CardioDiary: React.FC<DiaryWindowProps> = (props) => (
  <ConfirmDialogProvider>
    <CardioDiaryInner {...props} />
  </ConfirmDialogProvider>
);
