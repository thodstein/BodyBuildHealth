/** StudioPlatformExtras.tsx — сквозные инструменты студий: импорт тренировок
 * (CSV Strong/Hevy/FitNotes/generic, дедупликация, undo) и natural-language ввод
 * подходов. Только представление + вызовы движковых функций.
 */
import React, { useMemo, useState } from 'react';
import { ActionRow, EmptyState, Note, StatusTag, Worksheet } from './StudioKit';
import {
  parseWorkoutCsv,
  mergeWorkoutsIntoDiary,
  undoImportedWorkouts,
  type WorkoutImportResult,
  type ImportedWorkout,
  type ImportedWorkoutExercise,
} from '../../../engines/studios/workout-import.engine';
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

function notify(msg: string, kind: 'success' | 'warning' | 'info' = 'info') {
  try {
    (window as any).showToast?.(msg, kind);
  } catch {
    /* ignore */
  }
}

export const ImportWizard: React.FC<{ onClose?: () => void; onImported?: (count: number) => void }> = ({
  onClose,
  onImported,
}) => {
  const [csv, setCsv] = useState('');
  const [parsed, setParsed] = useState<WorkoutImportResult | null>(null);
  const [imported, setImported] = useState<{ added: ImportedWorkout[]; duplicates: number } | null>(null);
  const [undoCount, setUndoCount] = useState<number | null>(null);

  const handleParse = () => {
    const res = parseWorkoutCsv(csv);
    setParsed(res);
    setImported(null);
    setUndoCount(null);
  };

  const handleImport = () => {
    if (!parsed || parsed.workouts.length === 0) return;
    try {
      const existing = readDiary();
      const res = mergeWorkoutsIntoDiary(existing, parsed.workouts);
      localStorage.setItem(DIARY_KEY, JSON.stringify(res.merged));
      setImported({ added: res.added, duplicates: res.duplicates });
      setUndoCount(null);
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
      notify(`Импорт отменён: удалено ${res.removed}`, 'info');
    } catch {
      notify('Не удалось отменить импорт', 'warning');
    }
  };

  const placeholder = `Date,Workout Name,Exercise Name,Set Order,Weight,Reps,RPE\n2026-12-01,День A,Жим лёжа,1,100,8,8\n...`;

  return (
    <div className="tstudio-platform-import">
      <p className="tstudio-small tstudio-muted" style={{ marginTop: 0 }}>
        Поддерживаются CSV из Strong, Hevy, FitNotes и универсальный (date/exercise/weight/reps). Повторный импорт не
        дублирует записи; импорт можно отменить.
      </p>
      <textarea
        className="tstudio-input"
        aria-label="CSV тренировок"
        placeholder={placeholder}
        rows={5}
        value={csv}
        onChange={(e) => setCsv(e.target.value)}
        style={{ width: '100%', minHeight: 120, fontFamily: 'monospace', fontSize: 12 }}
      />
      <ActionRow>
        <button type="button" className="tstudio-btn" data-kind="primary" onClick={handleParse} disabled={!csv.trim()}>
          Разобрать CSV
        </button>
        <button
          type="button"
          className="tstudio-btn"
          onClick={handleImport}
          disabled={!parsed || parsed.workouts.length === 0}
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
          <div className="tstudio-row">
            <StatusTag tone={parsed.source === 'unknown' ? 'warn' : 'ok'}>Формат: {parsed.source}</StatusTag>
            <span className="tstudio-small tstudio-muted">
              Тренировок: {parsed.workouts.length} · пропущено строк: {parsed.skippedRows}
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
            <EmptyState title="Нет тренировок для импорта" hint="Проверьте заголовки CSV и даты." />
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

export const PlatformExtrasSection: React.FC<{
  onImported?: (count: number) => void;
}> = ({ onImported }) => {
  const addParsedSets = (sets: ParsedSetLine[]) => {
    if (!sets.length) return;
    try {
      const res = mergeWorkoutsIntoDiary(readDiary(), [parsedSetsToWorkout(sets)]);
      if (res.added.length === 0) {
        notify('Такая тренировка уже есть в дневнике — дубль пропущен', 'info');
        return;
      }
      localStorage.setItem(DIARY_KEY, JSON.stringify(res.merged));
      notify(`Добавлено в дневник: ${sets.length} подходов за ${localIsoDate()}`, 'success');
      onImported?.(res.added.length);
    } catch {
      notify('Не удалось сохранить быстрый ввод в дневник', 'warning');
    }
  };
  return (
    <>
      <Worksheet label="Импорт тренировок" desc="Strong / Hevy / FitNotes / CSV: предпросмотр, дедупликация, отмена">
        <ImportWizard onImported={onImported} />
      </Worksheet>
      <Worksheet label="Быстрый ввод" desc="Shorthand-строка подходов без сети → дневник за сегодня">
        <NaturalLanguageSetInput onAdd={addParsedSets} />
      </Worksheet>
    </>
  );
};

export default ImportWizard;
