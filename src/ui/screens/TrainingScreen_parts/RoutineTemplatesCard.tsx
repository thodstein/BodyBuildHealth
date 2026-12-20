/**
 * RoutineTemplatesCard.tsx — «Мои рутины»: библиотека шаблонов/рутин (D5).
 *
 * - «Рутина на сегодня» — шаблон, назначенный на день недели текущей локальной даты.
 * - Список сохранённых рутин: inline-переименование, дни недели чипами
 *   (Пн…Вс, aria-pressed), быстрый старт предзаполнения, удаление с inline-
 *   подтверждением (без window.confirm), редактор состава (упражнения/подходы).
 * - «Создать из тренировки» — последние до 8 тренировок истории → шаблон.
 * - «＋ Пустая рутина» — пустой шаблон с сразу открытым переименованием.
 *
 * Данные — localStorage `he_routine_templates_v1` (engine routine-templates).
 * Без `onStartTemplate` карточка сама пишет `he_diary_template` и шлёт событие
 * `diary-template-loaded` (форма записи дневника подхватывает payload).
 * Никаких window.confirm/alert/prompt; localStorage не читается на SSR.
 */
import React, { useMemo, useState } from 'react';
import type { WorkoutLog } from '../../../core/types';
import { isIsoDate, localIsoDate } from '../../../core/local-date';
import {
  ROUTINE_WEEKDAYS_RU,
  createEmptyRoutineTemplate,
  deleteRoutineTemplate,
  loadRoutineTemplates,
  routineForWeekday,
  routineStorageErrorMessage,
  routineTemplateFromWorkout,
  routineTemplateToDiaryPayload,
  updateRoutineTemplateExercises,
  updateRoutineTemplateMeta,
  upsertRoutineTemplate,
  type RoutineDiaryPayload,
  type RoutineStorageResult,
  type RoutineTemplate,
  type RoutineTemplateExercise,
  type RoutineTemplateSet,
} from '../../../engines/routine-templates.engine';
import { ruCount, RU_EXERCISES, RU_SETS, RU_TRAININGS } from '../../../engines/ru-plural';
import {
  getProfileUnits,
  weightFromDisplay,
  weightToDisplay,
  weightUnitLabel,
  type ProfileUnits,
} from '../../../core/profile-units';
import { diaryCard, diaryStyles } from './diary-tokens';

const btnBase: React.CSSProperties = {
  minHeight: 44,
  minWidth: 44,
  padding: '8px 12px',
  borderRadius: 10,
  fontSize: 12,
  fontWeight: 700,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 4,
  touchAction: 'manipulation',
  boxSizing: 'border-box',
};
const primaryBtn: React.CSSProperties = {
  ...btnBase,
  background: 'var(--accent)',
  color: '#000',
  border: 'none',
};
const ghostBtn: React.CSSProperties = {
  ...btnBase,
  background: 'rgba(255,255,255,0.05)',
  color: '#fff',
  border: '1px solid rgba(255,255,255,0.14)',
};
const dangerBtn: React.CSSProperties = {
  ...btnBase,
  background: 'rgba(239,68,68,0.12)',
  color: '#fca5a5',
  border: '1px solid rgba(239,68,68,0.3)',
};
const chipBtn: React.CSSProperties = {
  minHeight: 44,
  minWidth: 44,
  flex: '1 1 0',
  padding: '6px 0',
  borderRadius: 9,
  fontSize: 11,
  fontWeight: 700,
  cursor: 'pointer',
  touchAction: 'manipulation',
  boxSizing: 'border-box',
};
const compactInput: React.CSSProperties = {
  ...diaryStyles.input,
  minHeight: 44,
  padding: '8px 10px',
  minWidth: 0,
  width: '100%',
};
const sectionTitle: React.CSSProperties = {
  margin: '0 0 8px',
  fontSize: 11,
  fontWeight: 800,
  color: '#fff',
  letterSpacing: '0.3px',
  textTransform: 'uppercase',
};
const mutedText: React.CSSProperties = {
  fontSize: 11,
  color: 'rgba(255,255,255,0.7)',
};

function formatSetBrief(set: RoutineTemplateSet, units: ProfileUnits): string {
  const reps = set.reps != null && Number.isFinite(set.reps) ? Math.round(set.reps) : null;
  // Канон RoutineTemplateSet.weight — кг; показываем и редактируем в единицах профиля.
  const weight = set.weight != null && Number.isFinite(set.weight) ? set.weight : null;
  if (reps == null) {
    return weight != null ? `${weightToDisplay(weight, units)} ${weightUnitLabel(units)}` : '—';
  }
  let text = weight != null ? `${weightToDisplay(weight, units)}×${reps}` : `${reps} повт.`;
  if (set.rir != null && Number.isFinite(set.rir)) text += ` · RIR ${set.rir}`;
  return text;
}

function formatExerciseSets(sets: RoutineTemplateSet[], units: ProfileUnits): string {
  if (!Array.isArray(sets) || sets.length === 0) return 'подходы не заданы';
  const parts = sets.slice(0, 3).map((s) => formatSetBrief(s, units));
  if (sets.length > 3) parts.push(`+${sets.length - 3}`);
  return parts.join(', ');
}

function weekdayListText(weekdays: number[]): string {
  const days = Array.isArray(weekdays) ? weekdays : [];
  if (days.length === 0) return 'дни не отмечены';
  return [...days]
    .sort((a, b) => a - b)
    .map((d) => ROUTINE_WEEKDAYS_RU[d] ?? '')
    .filter(Boolean)
    .join(' · ');
}

function cloneExercises(list: RoutineTemplateExercise[]): RoutineTemplateExercise[] {
  return (Array.isArray(list) ? list : []).map((ex) => ({
    ...ex,
    sets: (Array.isArray(ex.sets) ? ex.sets : []).map((s) => ({ ...s })),
  }));
}

function parseNumInput(raw: string): number | null {
  const trimmed = String(raw ?? '')
    .trim()
    .replace(',', '.');
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

interface TemplateRowProps {
  tpl: RoutineTemplate;
  units: ProfileUnits;
  startInRename?: boolean;
  onRename: (name: string) => boolean;
  onToggleDay: (day: number) => void;
  onDelete: () => boolean;
  onSaveExercises: (exercises: RoutineTemplateExercise[]) => boolean;
  onStart: () => void;
}

const TemplateRow: React.FC<TemplateRowProps> = ({
  tpl,
  units,
  startInRename,
  onRename,
  onToggleDay,
  onDelete,
  onSaveExercises,
  onStart,
}) => {
  const [renaming, setRenaming] = useState(startInRename === true);
  const [nameDraft, setNameDraft] = useState(tpl.name);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [draftExercises, setDraftExercises] = useState<RoutineTemplateExercise[]>([]);
  // Сырой текст весовых инпутов редактора (ключ `${ei}:${si}`): в imperial
  // промежуточные '1'/'17'/'176.' не должны округляться kg→lb на каждом символе.
  const [weightDrafts, setWeightDrafts] = useState<Record<string, string>>({});
  const [newExerciseName, setNewExerciseName] = useState('');

  const activeDays = Array.isArray(tpl.weekdays) ? tpl.weekdays : [];
  const totalSets = tpl.exercises.reduce((sum, ex) => sum + (Array.isArray(ex.sets) ? ex.sets.length : 0), 0);
  const canStart = tpl.exercises.length > 0 && totalSets > 0;

  const openRename = () => {
    setNameDraft(tpl.name);
    setRenaming(true);
  };

  const saveRename = () => {
    if (onRename(nameDraft)) setRenaming(false);
  };

  const openCompose = () => {
    setDraftExercises(cloneExercises(tpl.exercises));
    setWeightDrafts({});
    setNewExerciseName('');
    setComposeOpen(true);
  };

  const cancelCompose = () => {
    setComposeOpen(false);
    setDraftExercises([]);
    setWeightDrafts({});
    setNewExerciseName('');
  };

  const updateDraftSet = (ei: number, si: number, patch: Partial<RoutineTemplateSet>) => {
    setDraftExercises((prev) =>
      prev.map((ex, i) =>
        i !== ei
          ? ex
          : {
              ...ex,
              sets: ex.sets.map((s, j) => (j !== si ? s : { ...s, ...patch })),
            },
      ),
    );
  };

  const addDraftSet = (ei: number) => {
    setDraftExercises((prev) =>
      prev.map((ex, i) => {
        if (i !== ei) return ex;
        const last = ex.sets[ex.sets.length - 1];
        const nextSet: RoutineTemplateSet = last ? { ...last } : { rir: null };
        return { ...ex, sets: [...ex.sets, nextSet] };
      }),
    );
    setWeightDrafts({});
  };

  const removeDraftSet = (ei: number, si: number) => {
    setDraftExercises((prev) =>
      prev.map((ex, i) => (i !== ei ? ex : { ...ex, sets: ex.sets.filter((_, j) => j !== si) })),
    );
    setWeightDrafts({});
  };

  const removeDraftExercise = (ei: number) => {
    setDraftExercises((prev) => prev.filter((_, i) => i !== ei));
    setWeightDrafts({});
  };

  const addDraftExercise = () => {
    const name = newExerciseName.replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!name) return;
    setDraftExercises((prev) => (prev.length >= 40 ? prev : [...prev, { name, sets: [] }]));
    setNewExerciseName('');
    setWeightDrafts({});
  };

  const saveCompose = () => {
    if (onSaveExercises(cloneExercises(draftExercises))) {
      setComposeOpen(false);
      setDraftExercises([]);
      setWeightDrafts({});
    }
  };

  return (
    <div
      data-testid="routine-item"
      data-routine-id={tpl.id}
      style={{
        padding: 10,
        borderRadius: 10,
        background: 'rgba(255,255,255,0.03)',
        border: '1px solid rgba(255,255,255,0.07)',
        marginBottom: 6,
        minWidth: 0,
      }}
    >
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
        {renaming ? (
          <div style={{ display: 'flex', gap: 6, flex: '1 1 220px', minWidth: 0, flexWrap: 'wrap' }}>
            <input
              type="text"
              aria-label="Название рутины"
              maxLength={60}
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              style={{ ...compactInput, flex: '1 1 140px' }}
            />
            <button type="button" onClick={saveRename} style={primaryBtn}>
              Сохранить
            </button>
            <button
              type="button"
              onClick={() => {
                setNameDraft(tpl.name);
                setRenaming(false);
              }}
              style={ghostBtn}
            >
              Отмена
            </button>
          </div>
        ) : (
          <>
            <div
              style={{
                fontSize: 12,
                fontWeight: 800,
                color: '#fff',
                minWidth: 0,
                flex: '1 1 140px',
                overflowWrap: 'anywhere',
              }}
            >
              {tpl.name}
            </div>
            <button type="button" onClick={openRename} style={ghostBtn}>
              Переименовать
            </button>
          </>
        )}
      </div>

      <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.68)', marginTop: 4, overflowWrap: 'anywhere' }}>
        {ruCount(tpl.exercises.length, RU_EXERCISES)} · {ruCount(totalSets, RU_SETS)}
      </div>
      {tpl.exercises.length > 0 && (
        <div
          style={{
            fontSize: 10,
            color: 'rgba(255,255,255,0.78)',
            marginTop: 4,
            lineHeight: 1.45,
            overflowWrap: 'anywhere',
          }}
        >
          {tpl.exercises
            .slice(0, 4)
            .map((ex) => `${ex.name} (${formatExerciseSets(ex.sets, units)})`)
            .join(' · ')}
          {tpl.exercises.length > 4 ? ` +${tpl.exercises.length - 4}` : ''}
        </div>
      )}

      <div
        role="group"
        aria-label={`Дни недели для рутины ${tpl.name}`}
        style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 8 }}
      >
        {ROUTINE_WEEKDAYS_RU.map((label, day) => {
          const active = activeDays.includes(day);
          return (
            <button
              key={day}
              type="button"
              data-weekday={day}
              aria-pressed={active}
              onClick={() => onToggleDay(day)}
              style={{
                ...chipBtn,
                background: active ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.035)',
                border: active ? '1px solid var(--accent)' : '1px solid rgba(255,255,255,0.1)',
                color: active ? 'var(--accent)' : 'rgba(255,255,255,0.78)',
              }}
            >
              {label}
            </button>
          );
        })}
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
        <button
          type="button"
          onClick={onStart}
          disabled={!canStart}
          title={canStart ? `Начать рутину ${tpl.name}` : 'В рутине нет упражнений — добавьте состав'}
          style={{
            ...primaryBtn,
            flex: '1 1 110px',
            opacity: canStart ? 1 : 0.45,
            cursor: canStart ? 'pointer' : 'not-allowed',
          }}
        >
          ▶ Начать
        </button>
        <button
          type="button"
          onClick={() => (composeOpen ? cancelCompose() : openCompose())}
          aria-expanded={composeOpen}
          style={{ ...ghostBtn, flex: '1 1 110px' }}
        >
          {composeOpen ? 'Свернуть состав' : 'Изменить состав'}
        </button>
        {!confirmDelete && (
          <button type="button" onClick={() => setConfirmDelete(true)} style={{ ...dangerBtn, flex: '1 1 90px' }}>
            Удалить
          </button>
        )}
      </div>
      {!canStart && !composeOpen && (
        <div style={{ ...mutedText, fontSize: 10, marginTop: 6 }}>
          В рутине нет упражнений — откройте «Изменить состав» или создайте шаблон из тренировки.
        </div>
      )}

      {confirmDelete && (
        <div
          data-testid="routine-delete-confirm"
          style={{
            display: 'flex',
            gap: 6,
            flexWrap: 'wrap',
            alignItems: 'center',
            marginTop: 8,
            padding: '8px 10px',
            borderRadius: 8,
            background: 'rgba(239,68,68,0.08)',
            border: '1px solid rgba(239,68,68,0.25)',
          }}
        >
          <span style={{ fontSize: 11, color: '#fca5a5', flex: '1 1 120px', minWidth: 0 }}>Удалить рутину?</span>
          <button
            type="button"
            onClick={() => {
              if (onDelete()) setConfirmDelete(false);
            }}
            style={dangerBtn}
          >
            Удалить
          </button>
          <button type="button" onClick={() => setConfirmDelete(false)} style={ghostBtn}>
            Отмена
          </button>
        </div>
      )}

      {composeOpen && (
        <div
          data-testid="routine-compose"
          style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid rgba(255,255,255,0.08)', minWidth: 0 }}
        >
          {draftExercises.length === 0 && (
            <div style={{ ...mutedText, fontSize: 10, marginBottom: 6 }}>В рутине пока нет упражнений</div>
          )}
          {draftExercises.map((ex, ei) => (
            <div
              key={ei}
              style={{
                marginBottom: 8,
                padding: 8,
                borderRadius: 8,
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.06)',
                minWidth: 0,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: '#fff', minWidth: 0, overflowWrap: 'anywhere' }}>
                  {ex.name}
                </span>
                <button
                  type="button"
                  aria-label={`Удалить упражнение ${ex.name}`}
                  onClick={() => removeDraftExercise(ei)}
                  style={{ ...dangerBtn, minWidth: 44, padding: '6px 10px' }}
                >
                  ✕
                </button>
              </div>
              {ex.sets.length === 0 && (
                <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.6)', margin: '4px 0' }}>Подходы не заданы</div>
              )}
              {ex.sets.map((set, si) => {
                const draftKey = `${ei}:${si}`;
                const weightDraft = weightDrafts[draftKey];
                return (
                  <div
                    key={si}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr) minmax(0,1fr) 44px',
                      gap: 4,
                      marginTop: 4,
                      alignItems: 'center',
                    }}
                  >
                    <input
                      type="text"
                      inputMode="decimal"
                      aria-label={`${ex.name}: вес подхода ${si + 1}`}
                      placeholder={weightUnitLabel(units)}
                      value={
                        weightDraft !== undefined
                          ? weightDraft
                          : set.weight != null
                            ? weightToDisplay(set.weight, units)
                            : ''
                      }
                      onChange={(e) => {
                        const raw = e.target.value;
                        setWeightDrafts((prev) => ({ ...prev, [draftKey]: raw }));
                        if (!raw.trim()) {
                          updateDraftSet(ei, si, { weight: undefined });
                          return;
                        }
                        // Промежуточный мусор ('.', ',', '-') не затирает текущий вес.
                        const n = parseNumInput(raw);
                        if (n != null && n >= 0) {
                          updateDraftSet(ei, si, { weight: weightFromDisplay(n, units) });
                        }
                      }}
                      onBlur={() => {
                        setWeightDrafts((prev) => {
                          if (!(draftKey in prev)) return prev;
                          const next = { ...prev };
                          delete next[draftKey];
                          return next;
                        });
                      }}
                      style={{ ...compactInput, padding: '6px 8px' }}
                    />
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      step="1"
                      aria-label={`${ex.name}: повторы подхода ${si + 1}`}
                      placeholder="повт"
                      value={set.reps ?? ''}
                      onChange={(e) => {
                        const n = parseNumInput(e.target.value);
                        updateDraftSet(ei, si, { reps: n != null && n >= 1 ? Math.round(n) : undefined });
                      }}
                      style={{ ...compactInput, padding: '6px 8px' }}
                    />
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={10}
                      step="1"
                      aria-label={`${ex.name}: RIR подхода ${si + 1}`}
                      placeholder="RIR"
                      value={set.rir ?? ''}
                      onChange={(e) => {
                        const n = parseNumInput(e.target.value);
                        updateDraftSet(ei, si, {
                          rir: n != null ? Math.min(10, Math.max(0, Math.round(n))) : null,
                        });
                      }}
                      style={{ ...compactInput, padding: '6px 8px' }}
                    />
                    <button
                      type="button"
                      aria-label={`${ex.name}: удалить подход ${si + 1}`}
                      onClick={() => removeDraftSet(ei, si)}
                      style={{ ...dangerBtn, minWidth: 44, minHeight: 44, padding: 0 }}
                    >
                      ✕
                    </button>
                  </div>
                );
              })}
              <button type="button" onClick={() => addDraftSet(ei)} style={{ ...ghostBtn, marginTop: 6 }}>
                ＋ подход
              </button>
            </div>
          ))}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              type="text"
              aria-label="Название нового упражнения"
              maxLength={120}
              placeholder="Упражнение"
              value={newExerciseName}
              onChange={(e) => setNewExerciseName(e.target.value)}
              style={{ ...compactInput, flex: '1 1 140px' }}
            />
            <button type="button" onClick={addDraftExercise} style={ghostBtn}>
              ＋ Упражнение
            </button>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
            <button type="button" onClick={saveCompose} style={{ ...primaryBtn, flex: '1 1 120px' }}>
              Сохранить состав
            </button>
            <button type="button" onClick={cancelCompose} style={ghostBtn}>
              Отмена
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export interface RoutineTemplatesCardProps {
  historyWorkouts: WorkoutLog[];
  /** `false` — передать шаблон в форму записи не удалось (например, хранилище недоступно). */
  onStartTemplate?: (tpl: RoutineTemplate, payload: RoutineDiaryPayload) => void | boolean;
  onClose?: () => void;
  /** Локальная дата «сегодня» YYYY-MM-DD — для тестов; по умолчанию `localIsoDate()`. */
  todayIso?: string;
}

export const RoutineTemplatesCard: React.FC<RoutineTemplatesCardProps> = ({
  historyWorkouts,
  onStartTemplate,
  onClose,
  todayIso,
}) => {
  const units = getProfileUnits();
  const [templates, setTemplates] = useState<RoutineTemplate[]>(() => loadRoutineTemplates());
  const [status, setStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  /** Последняя удалённая рутина — для «↩ Отменить» (undo без window.confirm). */
  const [lastDeleted, setLastDeleted] = useState<RoutineTemplate | null>(null);
  const [autoRenameId, setAutoRenameId] = useState<string | null>(null);

  const allWorkouts = useMemo<WorkoutLog[]>(
    () => (Array.isArray(historyWorkouts) ? historyWorkouts.filter((w) => !!w && typeof w === 'object') : []),
    [historyWorkouts],
  );

  const today = useMemo(() => {
    if (typeof todayIso === 'string' && isIsoDate(todayIso.trim())) return todayIso.trim();
    return localIsoDate();
  }, [todayIso]);

  const todayRoutine = useMemo(() => routineForWeekday(templates, today), [templates, today]);

  const recentWorkouts = useMemo(() => {
    const usable = allWorkouts.filter(
      (w) =>
        Array.isArray(w.exercises) &&
        w.exercises.some((e: any) => String(e?.exerciseName || e?.exerciseId || e?.name || '').trim() !== ''),
    );
    return [...usable]
      .sort((a, b) => {
        const da = String(a?.date || '').slice(0, 10);
        const db = String(b?.date || '').slice(0, 10);
        if (da !== db) return da < db ? 1 : -1;
        const ia = String(a?.id || '');
        const ib = String(b?.id || '');
        if (ia !== ib) return ia < ib ? 1 : -1;
        return 0;
      })
      .slice(0, 8);
  }, [allWorkouts]);

  const applyResult = (res: RoutineStorageResult, okText: string): boolean => {
    if (!res.ok) {
      setStatus({ kind: 'err', text: res.error || 'Не удалось сохранить рутины' });
      return false;
    }
    setTemplates(res.templates);
    setStatus({ kind: 'ok', text: okText });
    return true;
  };

  const handleRename = (tpl: RoutineTemplate, name: string): boolean => {
    const next = updateRoutineTemplateMeta(tpl, { name });
    return applyResult(upsertRoutineTemplate(next), 'Название сохранено');
  };

  const handleToggleDay = (tpl: RoutineTemplate, day: number) => {
    const current = Array.isArray(tpl.weekdays) ? tpl.weekdays : [];
    const nextDays = current.includes(day) ? current.filter((d) => d !== day) : [...current, day];
    const next = updateRoutineTemplateMeta(tpl, { weekdays: nextDays });
    applyResult(upsertRoutineTemplate(next), 'Расписание сохранено');
  };

  const handleDelete = (tpl: RoutineTemplate): boolean => {
    const res = deleteRoutineTemplate(tpl.id);
    const ok = applyResult(res, `Рутина удалена: ${tpl.name}`);
    if (ok) setLastDeleted(tpl);
    return ok;
  };

  const handleUndoDelete = () => {
    if (!lastDeleted) return;
    const res = upsertRoutineTemplate(lastDeleted);
    if (applyResult(res, `Рутина восстановлена: ${lastDeleted.name}`)) setLastDeleted(null);
  };

  const handleSaveExercises = (tpl: RoutineTemplate, exercises: RoutineTemplateExercise[]): boolean => {
    const next = updateRoutineTemplateExercises(tpl, exercises);
    return applyResult(upsertRoutineTemplate(next), 'Состав сохранён');
  };

  const handleCreateFromWorkout = (w: WorkoutLog) => {
    const tpl = routineTemplateFromWorkout(w);
    const setsCount = tpl.exercises.reduce((sum, ex) => sum + ex.sets.length, 0);
    applyResult(
      upsertRoutineTemplate(tpl),
      `Шаблон создан: ${tpl.name} · ${ruCount(tpl.exercises.length, RU_EXERCISES)} · ${ruCount(setsCount, RU_SETS)}`,
    );
  };

  const handleCreateEmpty = () => {
    const tpl = createEmptyRoutineTemplate();
    if (applyResult(upsertRoutineTemplate(tpl), `Пустая рутина создана: ${tpl.name}`)) {
      setAutoRenameId(tpl.id);
    }
  };

  const handleStart = (tpl: RoutineTemplate) => {
    const payload = routineTemplateToDiaryPayload(tpl);
    if (payload.exercises.length === 0 || payload.exercises.every((ex) => ex.sets.length === 0)) {
      setStatus({ kind: 'err', text: 'В рутине нет упражнений с подходами — добавьте состав перед стартом' });
      return;
    }
    if (onStartTemplate) {
      const ok = onStartTemplate(tpl, payload);
      if (ok === false) {
        setStatus({
          kind: 'err',
          text: 'Не удалось передать рутину в форму записи: локальное хранилище недоступно',
        });
        return;
      }
      setStatus({ kind: 'ok', text: `Старт: ${tpl.name}` });
      return;
    }
    if (typeof localStorage === 'undefined') {
      setStatus({ kind: 'err', text: 'Локальное хранилище недоступно — не удалось передать рутину в форму записи' });
      return;
    }
    try {
      localStorage.setItem('he_diary_template', JSON.stringify(payload));
    } catch (e) {
      setStatus({ kind: 'err', text: routineStorageErrorMessage(e) });
      return;
    }
    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(new Event('diary-template-loaded'));
      } catch {
        /* событие не критично: payload уже записан */
      }
    }
    setStatus({ kind: 'ok', text: `Рутина передана в форму записи: ${tpl.name}` });
  };

  return (
    <section
      data-pl="routine-templates"
      data-testid="routine-templates-card"
      aria-label="Мои рутины"
      style={{ ...diaryCard, boxSizing: 'border-box', maxWidth: '100%', minWidth: 0, overflowWrap: 'anywhere' }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
        <div style={{ minWidth: 0 }}>
          <h2 style={{ margin: 0, fontSize: 13, fontWeight: 800, color: '#fff' }}>📋 Мои рутины</h2>
          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.65)', marginTop: 2 }}>
            Шаблоны тренировок: расписание по дням недели и быстрый старт
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть мои рутины"
            style={{ ...ghostBtn, minWidth: 44, padding: '8px 10px' }}
          >
            ✕
          </button>
        )}
      </div>

      {status && (
        <div
          role="status"
          aria-live="polite"
          data-testid="routine-templates-status"
          style={{
            marginBottom: 8,
            fontSize: 11,
            padding: '6px 10px',
            borderRadius: 8,
            background: status.kind === 'ok' ? 'rgba(34,197,94,0.1)' : 'rgba(239,68,68,0.1)',
            border: `1px solid ${status.kind === 'ok' ? 'rgba(34,197,94,0.3)' : 'rgba(239,68,68,0.35)'}`,
            color: status.kind === 'ok' ? '#22c55e' : '#fca5a5',
            overflowWrap: 'anywhere',
          }}
        >
          {status.text}
        </div>
      )}

      {lastDeleted && (
        <div
          data-testid="routine-undo-delete"
          style={{
            display: 'flex',
            gap: 6,
            flexWrap: 'wrap',
            alignItems: 'center',
            marginBottom: 8,
            padding: '8px 10px',
            borderRadius: 8,
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid rgba(255,255,255,0.12)',
          }}
        >
          <span style={{ fontSize: 11, color: '#fff', flex: '1 1 140px', minWidth: 0, overflowWrap: 'anywhere' }}>
            Удалена рутина: {lastDeleted.name}
          </span>
          <button type="button" onClick={handleUndoDelete} style={ghostBtn}>
            ↩ Отменить
          </button>
          <button
            type="button"
            onClick={() => setLastDeleted(null)}
            aria-label="Скрыть отмену удаления"
            style={{ ...ghostBtn, minWidth: 44, padding: '8px 10px' }}
          >
            ✕
          </button>
        </div>
      )}

      {/* (a) Рутина на сегодня */}
      <div data-testid="routine-today" style={{ ...diaryCard, marginBottom: 8 }}>
        <h3 style={sectionTitle}>Рутина на сегодня</h3>
        {todayRoutine ? (
          <div
            style={{
              padding: 10,
              borderRadius: 10,
              background: 'rgba(255,255,255,0.04)',
              border: '1px solid var(--accent)',
              minWidth: 0,
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 800, color: '#fff', overflowWrap: 'anywhere' }}>
              {todayRoutine.name}
            </div>
            <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.72)', marginTop: 2 }}>
              {weekdayListText(todayRoutine.weekdays)} · {ruCount(todayRoutine.exercises.length, RU_EXERCISES)}
            </div>
            <button
              type="button"
              onClick={() => handleStart(todayRoutine)}
              disabled={todayRoutine.exercises.length === 0}
              title={
                todayRoutine.exercises.length > 0 ? `Начать рутину ${todayRoutine.name}` : 'В рутине нет упражнений'
              }
              style={{
                ...primaryBtn,
                width: '100%',
                marginTop: 8,
                opacity: todayRoutine.exercises.length === 0 ? 0.45 : 1,
                cursor: todayRoutine.exercises.length === 0 ? 'not-allowed' : 'pointer',
              }}
            >
              ▶ Начать
            </button>
          </div>
        ) : (
          <div style={mutedText}>На сегодня рутина не назначена — отметьте день недели у шаблона.</div>
        )}
      </div>

      {/* (b) Сохранённые рутины */}
      <div data-testid="routine-list" style={{ ...diaryCard, marginBottom: 8 }}>
        <h3 style={sectionTitle}>Сохранённые рутины</h3>
        {templates.length === 0 ? (
          <div style={mutedText}>
            Сохранённых рутин пока нет. Создайте шаблон из тренировки или начните с пустой рутины.
          </div>
        ) : (
          templates.map((tpl) => (
            <TemplateRow
              key={tpl.id}
              tpl={tpl}
              units={units}
              startInRename={autoRenameId === tpl.id}
              onRename={(name) => handleRename(tpl, name)}
              onToggleDay={(day) => handleToggleDay(tpl, day)}
              onDelete={() => handleDelete(tpl)}
              onSaveExercises={(exercises) => handleSaveExercises(tpl, exercises)}
              onStart={() => handleStart(tpl)}
            />
          ))
        )}
        <button type="button" onClick={handleCreateEmpty} style={{ ...ghostBtn, width: '100%', marginTop: 6 }}>
          ＋ Пустая рутина
        </button>
      </div>

      {/* (c) Создать из тренировки */}
      <div data-testid="routine-create" style={{ ...diaryCard, marginBottom: 0 }}>
        <h3 style={sectionTitle}>Создать из тренировки</h3>
        {recentWorkouts.length === 0 ? (
          <div style={mutedText}>
            {allWorkouts.length > 0
              ? 'В истории нет тренировок с упражнениями — шаблон пока не из чего собрать.'
              : 'Пока нет тренировок для шаблона'}
          </div>
        ) : (
          <>
            <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.65)', marginBottom: 6 }}>
              Последние {recentWorkouts.length} из {ruCount(allWorkouts.length, RU_TRAININGS)} — выберите тренировку,
              чтобы сохранить её как рутину.
            </div>
            {recentWorkouts.map((w) => {
              const dateLabel = String(w.date || '').slice(0, 10) || 'дата не указана';
              const exList = Array.isArray(w.exercises)
                ? w.exercises.filter(
                    (e: any) => String(e?.exerciseName || e?.exerciseId || e?.name || '').trim() !== '',
                  )
                : [];
              const setsCount = exList.reduce((sum, e: any) => sum + (Array.isArray(e?.sets) ? e.sets.length : 0), 0);
              return (
                <div
                  key={String(w.id || `${dateLabel}_${w.split || ''}`)}
                  data-testid="routine-create-row"
                  data-workout-id={String(w.id || '')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    flexWrap: 'wrap',
                    padding: '8px 0',
                    borderBottom: '1px solid rgba(255,255,255,0.05)',
                    minWidth: 0,
                  }}
                >
                  <div style={{ minWidth: 0, flex: '1 1 140px' }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#fff', overflowWrap: 'anywhere' }}>
                      {w.split || 'Тренировка'}
                    </div>
                    <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.65)' }}>
                      {dateLabel} · {ruCount(exList.length, RU_EXERCISES)} · {ruCount(setsCount, RU_SETS)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCreateFromWorkout(w)}
                    style={{ ...ghostBtn, borderColor: 'var(--accent)', color: 'var(--accent)' }}
                  >
                    Создать шаблон
                  </button>
                </div>
              );
            })}
          </>
        )}
      </div>
    </section>
  );
};

export default RoutineTemplatesCard;
