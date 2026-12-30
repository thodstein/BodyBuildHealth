/** StudioPlatformExtras.tsx — сквозные инструменты студий: импорт тренировок
 * (Strong/Hevy/FitNotes/Liftosaur CSV, wger JSON, дедупликация, undo),
 * CSV-экспорт дневника и natural-language ввод подходов.
 * Только представление + вызовы движковых функций.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ActionRow, EmptyState, Note, StatusTag, Worksheet } from './StudioKit';
import {
  parseWorkoutImport,
  mergeWorkoutsIntoDiary,
  undoImportedWorkouts,
  WORKOUT_IMPORT_SOURCE_LABELS,
  type WorkoutImportResult,
  type ImportedWorkout,
  type ImportedWorkoutExercise,
} from '../../../engines/studios/workout-import.engine';
import {
  exportWorkoutsExtendedCsv,
  exportWorkoutsHevyStyleCsv,
  exportWorkoutsStrongStyleCsv,
} from '../../../engines/diary-csv-presets';
import { saveCsvApk, shareOutcomeLabel } from '../../../core/apk-share';
import type { StrengthLogEntry, WorkoutLog } from '../../../core/types';
import { parseSetLines, type ParsedSetLine } from '../../../engines/studios/training-nl.engine';
import { localIsoDate } from '../../../core/local-date';
import './StudioPlatformExtras.css';

const DIARY_KEY = 'he_workout_log_v2';

function readDiary(): unknown[] {
  try {
    const raw = localStorage.getItem(DIARY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

type ToastWindow = Window & { showToast?: (message: string, kind?: string) => void };

function notify(msg: string, kind: 'success' | 'warning' | 'info' = 'info') {
  try {
    (window as ToastWindow).showToast?.(msg, kind);
  } catch {
    /* ignore */
  }
}

export const ImportWizard: React.FC<{
  onClose?: () => void;
  onImported?: (count: number) => void;
  onDiaryChange?: () => void;
}> = ({ onClose, onImported, onDiaryChange }) => {
  const [csv, setCsv] = useState('');
  const [parsed, setParsed] = useState<WorkoutImportResult | null>(null);
  const [parsedText, setParsedText] = useState<string | null>(null);
  const [imported, setImported] = useState<{ added: ImportedWorkout[]; duplicates: number } | null>(null);
  const [undoCount, setUndoCount] = useState<number | null>(null);

  // Предпросмотр действителен только для текста, который реально разобран:
  // после правки textarea старый разбор нельзя импортировать (иначе в дневник
  // уйдёт устаревший набор). Требуем повторного «Разобрать».
  const isStale = parsed !== null && parsedText !== csv;

  const handleParse = () => {
    const res = parseWorkoutImport(csv);
    setParsed(res);
    setParsedText(csv);
    setImported(null);
    setUndoCount(null);
  };

  const handleImport = () => {
    if (!parsed || parsedText !== csv || parsed.workouts.length === 0) return;
    try {
      const existing = readDiary();
      const res = mergeWorkoutsIntoDiary(existing, parsed.workouts);
      localStorage.setItem(DIARY_KEY, JSON.stringify(res.merged));
      setImported({ added: res.added, duplicates: res.duplicates });
      setUndoCount(null);
      onDiaryChange?.();
      onImported?.(res.added.length);
      notify(`Импортировано тренировок: ${res.added.length} (дублей: ${res.duplicates})`, 'success');
    } catch {
      notify('Не удалось сохранить импорт в дневник', 'warning');
    }
  };

  const handleUndo = () => {
    if (!imported || imported.added.length === 0) return;
    try {
      const current = readDiary();
      const res = undoImportedWorkouts(current, imported.added);
      localStorage.setItem(DIARY_KEY, JSON.stringify(res.merged));
      setUndoCount(res.removed);
      setImported(null);
      onDiaryChange?.();
      notify(`Импорт отменён: удалено ${res.removed}`, 'info');
    } catch {
      notify('Не удалось отменить импорт', 'warning');
    }
  };

  const placeholder =
    'Workout DateTime,Program,Day Name,Exercise,Is Warmup Set?,Required Reps,Completed Reps,Is AMRAP?,Required RPE,Completed RPE,Log RPE?,Required Weight Value,Required Weight Unit,Completed Weight Value,Completed Weight Unit,Ask Weight?,Completed Reps Time,Target Muscles,Synergist Muscles,Notes\n' +
    '2026-12-01T18:30:00.000Z,Demo Program,Day A,Bench Press,0,5,5,0,8,8.5,0,70,kg,70,kg,0,25,,\n' +
    '… или JSON wger: {"sessions":[...],"logs":[...]}';

  const sourceLabel = parsed?.formatLabel ?? (parsed ? WORKOUT_IMPORT_SOURCE_LABELS[parsed.source] : '');

  return (
    <div className="tstudio-platform-import">
      <p className="tstudio-small tstudio-muted" style={{ marginTop: 0 }}>
        Поддерживаются Strong / Hevy / FitNotes / Liftosaur CSV / wger JSON (сессии+логи) / универсальный CSV. Повторный
        импорт не дублирует записи; импорт можно отменить.
      </p>
      <textarea
        className="tstudio-input"
        aria-label="CSV / JSON тренировок"
        placeholder={placeholder}
        rows={5}
        value={csv}
        onChange={(e) => setCsv(e.target.value)}
        style={{ width: '100%', minHeight: 120, fontFamily: 'monospace', fontSize: 12 }}
      />
      <ActionRow>
        <button type="button" className="tstudio-btn" data-kind="primary" onClick={handleParse} disabled={!csv.trim()}>
          Разобрать
        </button>
        <button
          type="button"
          className="tstudio-btn"
          onClick={handleImport}
          disabled={!parsed || isStale || parsed.workouts.length === 0}
        >
          Импортировать в дневник
        </button>
        <button
          type="button"
          className="tstudio-btn"
          data-kind="ghost"
          onClick={handleUndo}
          disabled={!imported || imported.added.length === 0}
        >
          Отменить импорт
        </button>
        {onClose ? (
          <button type="button" className="tstudio-btn" data-kind="ghost" onClick={onClose}>
            Закрыть
          </button>
        ) : null}
      </ActionRow>

      {parsed && (
        <div style={{ marginTop: 10 }}>
          {isStale ? <Note tone="warn">Текст изменён — нажмите „Разобрать“ заново.</Note> : null}
          <div className="tstudio-row">
            <StatusTag tone={parsed.source === 'unknown' ? 'warn' : 'ok'}>Формат: {sourceLabel}</StatusTag>
            <span className="tstudio-small tstudio-muted">
              Тренировок: {parsed.workouts.length} · пропущено строк: {parsed.skippedRows}
              {typeof parsed.warmupSkipped === 'number' ? ` · warmup-сеты пропущены: ${parsed.warmupSkipped}` : ''}
            </span>
          </div>
          {parsed.warnings.length > 0 ? (
            <Note tone="warn">
              {parsed.warnings.slice(0, 5).join(' · ')}
              {parsed.warnings.length > 5 ? ` · ещё ${parsed.warnings.length - 5}` : ''}
            </Note>
          ) : null}
          {parsed.workouts.length > 0 ? (
            <ul className="tstudio-small" style={{ margin: '8px 0 0', paddingLeft: 18 }}>
              {parsed.workouts.slice(0, 4).map((w, i) => (
                <li key={`${w.date}-${i}`}>
                  {w.date} · {w.name || 'Тренировка'} ·{' '}
                  {w.exercises.map((e) => `${e.exerciseName} (${e.sets.length})`).join(', ')}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="Нет тренировок для импорта" hint="Проверьте заголовки CSV / структуру JSON и даты." />
          )}
        </div>
      )}
      {imported && (
        <Note tone="signal">
          Импортировано: {imported.added.length} · дублей пропущено: {imported.duplicates}. Можно отменить кнопкой выше.
        </Note>
      )}
      {undoCount != null && <Note tone="neutral">Импорт отменён, удалено записей: {undoCount}.</Note>}
    </div>
  );
};

export const NaturalLanguageSetInput: React.FC<{
  onAdd: (sets: ParsedSetLine[]) => void;
  placeholder?: string;
  label?: string;
}> = ({ onAdd, placeholder, label }) => {
  const [text, setText] = useState('');
  const parsed = useMemo(() => parseSetLines(text), [text]);
  const add = () => {
    if (parsed.length === 0) return;
    onAdd(parsed);
    setText('');
  };
  return (
    <div className="tstudio-platform-nl">
      <label className="tstudio-field-label" htmlFor="tstudio-nl-sets">
        {label || 'Быстрый ввод подходов (100x8@9, жим 80x10@8, x10@7)'}
      </label>
      <textarea
        id="tstudio-nl-sets"
        className="tstudio-input"
        rows={3}
        aria-label="Быстрый ввод подходов"
        placeholder={placeholder || 'Жим лёжа 100x8@9\nПрисед 140x5@8; тяга 180x3@9'}
        value={text}
        onChange={(e) => setText(e.target.value)}
        style={{ width: '100%', minHeight: 84, fontFamily: 'monospace', fontSize: 12 }}
      />
      <div className="tstudio-row" style={{ marginTop: 6 }}>
        <StatusTag tone={parsed.length > 0 ? 'ok' : 'neutral'}>Распознано: {parsed.length}</StatusTag>
        {parsed.slice(0, 3).map((p, i) => (
          <span key={i} className="tstudio-small tstudio-muted">
            {p.exerciseName ? `${p.exerciseName}: ` : ''}
            {p.weightKg ?? '—'}×{p.reps}
            {p.rpe != null ? ` @${p.rpe}` : ''}
            {p.rir != null ? ` RIR${p.rir}` : ''}
          </span>
        ))}
      </div>
      <ActionRow>
        <button type="button" className="tstudio-btn" data-kind="primary" onClick={add} disabled={parsed.length === 0}>
          Добавить подходы
        </button>
      </ActionRow>
    </div>
  );
};

/** Сгруппировать распознанные подходы в одну тренировку для дневника. */
function parsedSetsToWorkout(sets: ParsedSetLine[]): ImportedWorkout {
  const byName = new Map<string, ImportedWorkoutExercise>();
  for (const s of sets) {
    const name = (s.exerciseName || 'Упражнение').trim() || 'Упражнение';
    let ex = byName.get(name);
    if (!ex) {
      ex = { exerciseName: name, sets: [] };
      byName.set(name, ex);
    }
    const set: ImportedWorkoutExercise['sets'][number] = { weightKg: s.weightKg ?? 0, reps: s.reps };
    if (s.rpe != null) set.rpe = s.rpe;
    if (s.rir != null) set.rir = s.rir;
    ex.sets.push(set);
  }
  return {
    date: localIsoDate(),
    name: 'Быстрый ввод',
    source: 'nl',
    exercises: Array.from(byName.values()),
  };
}

type ExportableSet = StrengthLogEntry['sets'][number] & {
  setType?: string;
  isWarmup?: boolean;
  notes?: string;
  isPR?: boolean;
  setNumber?: number;
};

interface ExportableExercise extends Omit<StrengthLogEntry, 'sets'> {
  sets: ExportableSet[];
}

interface ExportableWorkout extends Omit<WorkoutLog, 'exercises'> {
  exercises: ExportableExercise[];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function numOrNull(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value.trim().replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function strOf(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Записи he_workout_log_v2 (импорт, сессии v2, WorkoutLog) → WorkoutLog[] для CSV-пресетов. */
function diaryToLoggerWorkouts(entries: unknown[]): ExportableWorkout[] {
  const out: ExportableWorkout[] = [];
  entries.forEach((rawEntry, entryIndex) => {
    const entry = asRecord(rawEntry);
    if (!entry) return;
    const dateMatch = /^(\d{4}-\d{2}-\d{2})/.exec(strOf(entry.date));
    if (!dateMatch) return;
    const date = dateMatch[1];

    const rawExercises = Array.isArray(entry.exercises) ? entry.exercises : [];
    const exercises: ExportableExercise[] = [];
    rawExercises.forEach((rawExercise, exIndex) => {
      const ex = asRecord(rawExercise);
      if (!ex) return;
      const name = strOf(ex.exerciseName) || strOf(ex.name) || strOf(ex.exerciseId);
      if (!name) return;
      const rawSets = Array.isArray(ex.sets) ? ex.sets : [];
      const sets: ExportableSet[] = [];
      rawSets.forEach((rawSet) => {
        const s = asRecord(rawSet);
        if (!s) return;
        const weightVal = s.weightKg !== undefined && s.weightKg !== null ? s.weightKg : s.weight;
        const weight = numOrNull(weightVal);
        const repsRaw = numOrNull(s.reps);
        if (weight === null || repsRaw === null) return;
        const set: ExportableSet = {
          weight: round2(Math.max(0, weight)),
          reps: Math.max(0, Math.round(repsRaw)),
          rir: 0,
        };
        const rir = numOrNull(s.rir);
        if (rir !== null && s.rirMissing !== true) {
          set.rir = round2(Math.max(0, Math.min(10, rir)));
        } else {
          // RIR не вводили — не выдумываем 0: пресет оставит ячейку пустой.
          set.rirMissing = true;
        }
        const rpe = numOrNull(s.rpe);
        if (rpe !== null && rpe > 0 && rpe <= 10) set.rpe = round2(rpe);
        const setType = strOf(s.setType);
        if (setType) set.setType = setType;
        if (s.isWarmup === true) set.isWarmup = true;
        const notes = strOf(s.notes);
        if (notes) set.notes = notes;
        if (s.isPR === true) set.isPR = true;
        const setNumber = numOrNull(s.setNumber);
        if (setNumber !== null && setNumber > 0) set.setNumber = Math.round(setNumber);
        sets.push(set);
      });
      if (sets.length === 0) return;
      const totalVolume = sets.reduce((sum, s) => sum + s.weight * s.reps, 0);
      exercises.push({
        id: strOf(ex.id) || `diary_${date}_${entryIndex}_${exIndex}`,
        date,
        exerciseId: strOf(ex.exerciseId) || name,
        exerciseName: name,
        sets,
        totalVolume: round2(totalVolume),
        estimated1RM: 0,
        isCompound: false,
      });
    });
    if (exercises.length === 0) return;
    const split = strOf(entry.split) || strOf(entry.name) || strOf(entry.focus) || 'Тренировка';
    const duration = numOrNull(entry.duration ?? entry.durationMin) ?? 0;
    const overallRpe = numOrNull(entry.overallRPE ?? entry.avgIntensity) ?? 0;
    const recovery = numOrNull(entry.recoveryBefore) ?? 0;
    const workout: ExportableWorkout = {
      id: strOf(entry.id) || strOf(entry.sessionId) || `diary_${date}_${entryIndex}`,
      date,
      duration: Math.max(0, Math.round(duration)),
      exercises,
      overallRPE: overallRpe,
      recoveryBefore: recovery,
      split,
    };
    if (typeof entry.weekNumber === 'number' && Number.isFinite(entry.weekNumber)) {
      workout.weekNumber = entry.weekNumber;
    }
    const notes = strOf(entry.notes);
    if (notes) workout.notes = notes;
    const source = strOf(entry.source);
    if (source) workout.source = source;
    out.push(workout);
  });
  return out;
}

type DiaryExportKind = 'strong' | 'hevy' | 'extended';

interface DiaryExportDef {
  kind: DiaryExportKind;
  label: string;
  px: string;
  fileName: (date: string) => string;
  toCsv: (workouts: WorkoutLog[]) => string;
}

const DIARY_EXPORT_DEFS: readonly DiaryExportDef[] = [
  {
    kind: 'strong',
    label: 'CSV Strong-вид',
    px: 'export-csv-strong',
    fileName: (date) => `diary_strong_${date}.csv`,
    toCsv: exportWorkoutsStrongStyleCsv,
  },
  {
    kind: 'hevy',
    label: 'CSV Hevy-вид',
    px: 'export-csv-hevy',
    fileName: (date) => `diary_hevy_${date}.csv`,
    toCsv: exportWorkoutsHevyStyleCsv,
  },
  {
    kind: 'extended',
    label: 'CSV расширенный',
    px: 'export-csv-extended',
    fileName: (date) => `diary_extended_${date}.csv`,
    toCsv: exportWorkoutsExtendedCsv,
  },
];

export const DiaryCsvExport: React.FC<{ version?: number }> = ({ version = 0 }) => {
  const [status, setStatus] = useState<{ kind: 'ok' | 'warn'; text: string } | null>(null);
  const [busyKind, setBusyKind] = useState<DiaryExportKind | null>(null);
  const workouts = useMemo(() => diaryToLoggerWorkouts(readDiary()), [version]);
  const isEmpty = workouts.length === 0;

  const handleExport = async (def: DiaryExportDef) => {
    const latest = diaryToLoggerWorkouts(readDiary());
    if (latest.length === 0) {
      setStatus({ kind: 'warn', text: 'Нет тренировок для экспорта' });
      notify('Нет тренировок для экспорта', 'warning');
      return;
    }
    setBusyKind(def.kind);
    setStatus(null);
    try {
      const csv = def.toCsv(latest);
      const file = def.fileName(localIsoDate());
      const outcome = await saveCsvApk(file, csv);
      const outcomeLabel = shareOutcomeLabel(outcome);
      if (outcome === 'failed') {
        setStatus({ kind: 'warn', text: `${def.label}: ${outcomeLabel}` });
        notify(`Не удалось экспортировать ${def.label}`, 'warning');
      } else {
        setStatus({ kind: 'ok', text: `${def.label}: ${outcomeLabel} · ${file}` });
        notify(`${def.label}: ${outcomeLabel} · ${file}`, 'success');
      }
    } catch {
      setStatus({ kind: 'warn', text: `${def.label}: ошибка экспорта` });
      notify('Не удалось экспортировать CSV дневника', 'warning');
    } finally {
      setBusyKind(null);
    }
  };

  return (
    <div className="tstudio-platform-export">
      <p className="tstudio-small tstudio-muted" style={{ marginTop: 0 }}>
        Экспорт дневника тренировок в CSV (вес в кг). На устройстве открывается системный диалог сохранения/отправки, в
        браузере файл скачивается.
      </p>
      <ActionRow>
        {DIARY_EXPORT_DEFS.map((def) => (
          <button
            key={def.kind}
            type="button"
            className="tstudio-btn"
            data-px={def.px}
            disabled={isEmpty || busyKind !== null}
            onClick={() => void handleExport(def)}
          >
            {busyKind === def.kind ? 'Экспорт…' : def.label}
          </button>
        ))}
      </ActionRow>
      {isEmpty ? <span className="tstudio-small tstudio-muted">Нет тренировок для экспорта</span> : null}
      {status ? <Note tone={status.kind === 'ok' ? 'signal' : 'warn'}>{status.text}</Note> : null}
      <Note tone="neutral">CSV-экспорт также доступен в Дневнике тренировок → Центр данных.</Note>
    </div>
  );
};

export const PlatformExtrasSection: React.FC<{
  onImported?: (count: number) => void;
}> = ({ onImported }) => {
  const [diaryRevision, setDiaryRevision] = useState(0);
  const bumpDiary = () => setDiaryRevision((v) => v + 1);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === DIARY_KEY || event.key === null) bumpDiary();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const addParsedSets = (sets: ParsedSetLine[]) => {
    if (!sets.length) return;
    try {
      const res = mergeWorkoutsIntoDiary(readDiary(), [parsedSetsToWorkout(sets)]);
      if (res.added.length === 0) {
        notify('Такая тренировка уже есть в дневнике — дубль пропущен', 'info');
        return;
      }
      localStorage.setItem(DIARY_KEY, JSON.stringify(res.merged));
      bumpDiary();
      notify(`Добавлено в дневник: ${sets.length} подходов за ${localIsoDate()}`, 'success');
      onImported?.(res.added.length);
    } catch {
      notify('Не удалось сохранить быстрый ввод в дневник', 'warning');
    }
  };
  return (
    <>
      <Worksheet
        label="Импорт тренировок"
        desc="Strong / Hevy / FitNotes / Liftosaur CSV / wger JSON: предпросмотр, дедупликация, отмена"
      >
        <ImportWizard
          onDiaryChange={bumpDiary}
          onImported={(count) => {
            bumpDiary();
            onImported?.(count);
          }}
        />
      </Worksheet>
      <Worksheet label="Экспорт дневника" desc="CSV Strong-вид / Hevy-вид / расширенный: вес в кг">
        <DiaryCsvExport version={diaryRevision} />
      </Worksheet>
      <Worksheet label="Быстрый ввод" desc="Shorthand-строка подходов без сети → дневник за сегодня">
        <NaturalLanguageSetInput onAdd={addParsedSets} />
      </Worksheet>
    </>
  );
};

export default ImportWizard;
