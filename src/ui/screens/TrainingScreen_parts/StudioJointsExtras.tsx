/** StudioJointsExtras.tsx — дополнительные карточки студии суставов:
 * «Дневник симптомов», карточка протокола, библиотека протоколов (J-02),
 * батарея тестов и действия отчёта.
 *
 * Дневник/тесты/отчёт — представление на готовых пропсах (структурные типы ниже).
 * Библиотека протоколов (`ProtocolLibrarySection`) и «Напоминать» в `ProtocolCard`
 * работают напрямую с движками `protocol-scheduler.engine` (журнал, приверженность,
 * недельный план) и `protocol-reminders.engine` (локальные напоминания), а «В план
 * недели» отправляет корректный limiter-payload в ПЛ-планировщик (в ББ-плане мост
 * упражнения не добавляет — честный статус без ложного «применено»).
 * Направление «Тренировочный журнал мастера»: примитивы StudioKit, классы
 * `.tstudio-joints-*`, токены темы, 44px-цели, без нативных select/checkbox.
 * Формулировки — наблюдения и ориентиры, не диагноз.
 */
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ruCount, type RuPluralForms } from '../../../engines/ru-plural';
import { isIsoDate, localIsoDate, parseLocalIsoDate } from '../../../core/local-date';
import { loadFeatureNotifyPrefs } from '../../../core/notifications';
import { copyOrShareText } from '../../../core/apk-share';
import {
  PROTOCOL_LIBRARY,
  buildWeeklyProtocolPlan,
  protocolAdherence,
  saveProtocolCompletion,
  type JointProtocol as EngineJointProtocol,
} from '../../../engines/studios/protocol-scheduler.engine';
import {
  loadProtocolReminderPrefs,
  saveProtocolReminderPrefsChecked,
  syncProtocolReminders,
  type ProtocolReminderPrefs,
  type ProtocolReminderSyncResult,
} from '../../../engines/studios/protocol-reminders.engine';
import {
  POSTURE_REMINDER_DEFAULT_SNOOZE_MIN,
  POSTURE_REMINDER_EVERY_OPTIONS_MIN,
  POSTURE_REMINDER_TIP_RU,
  isValidPostureQuietTime,
  loadPostureReminderState,
  sanitizePostureReminderState,
  savePostureReminderState,
  shouldShowPostureReminder,
  snoozePostureReminder,
  type PostureReminderState,
} from '../../../engines/studios/posture-reminder';
import {
  REHAB_LEVELS,
  REHAB_LEVEL_LABEL_RU,
  REHAB_PLAN_WEEKS,
  REHAB_REGIONS,
  REHAB_REGION_LABEL_RU,
  buildRehabPlan4Week,
  rehabPlanDayDate,
  rehabPlanToText,
  type RehabLevel,
  type RehabPlan,
  type RehabPlanItem,
  type RehabRegion,
} from '../../../engines/studios/rehab-plan.engine';
import { applyToPlanner, getPlannerApply } from './planner-bridge';
import { ExerciseMedia } from './ExerciseMedia';
import { MobilityRoutinePlayer } from './WorkoutTimersPanel';
import {
  EmptyState,
  Field,
  InlineSheet,
  LedgerTable,
  Note,
  StatusTag,
  Stepper,
  Worksheet,
  type LedgerColumn,
} from './StudioKit';
import './TrainingStudio.css';
import './StudioJointsExtras.css';

const DASH = '—';

const RU_TIMES_PER_WEEK: RuPluralForms = ['раз в неделю', 'раза в неделю', 'раз в неделю'];

const JOINT_LABEL_RU: Record<string, string> = {
  shoulder: 'Плечо',
  elbow: 'Локоть',
  wrist: 'Запястье',
  spine: 'Спина',
  hip: 'Таз / бедро',
  knee: 'Колено',
  ankle: 'Голеностоп',
  neck: 'Шея',
  general: 'Общий',
};

const DEFAULT_JOINTS: Array<{ id: string; label: string }> = [
  { id: 'shoulder', label: 'Плечо' },
  { id: 'elbow', label: 'Локоть' },
  { id: 'wrist', label: 'Запястье' },
  { id: 'spine', label: 'Спина' },
  { id: 'hip', label: 'Таз / бедро' },
  { id: 'knee', label: 'Колено' },
  { id: 'ankle', label: 'Голеностоп' },
  { id: 'neck', label: 'Шея' },
];

function jointLabel(joint: string): string {
  return JOINT_LABEL_RU[joint] || joint;
}

/* ── Форматирование (детерминированное, русская локаль) ─────────────────── */

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function isValidIsoDate(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function clampValue(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function finiteOr(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function fmtNum(v: number | null | undefined, digits = 1): string {
  if (v == null || typeof v !== 'number' || !Number.isFinite(v)) return DASH;
  const factor = 10 ** digits;
  const rounded = Math.round(v * factor) / factor;
  const raw = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(digits).replace(/0+$/, '').replace(/\.$/, '');
  return raw.replace('.', ',');
}

function fmtSignedDelta(delta: number): string {
  const rounded = Math.round(delta * 100) / 100;
  if (rounded > 0) return `+${fmtNum(rounded, 1)}`;
  if (rounded < 0) return `−${fmtNum(Math.abs(rounded), 1)}`;
  return '0';
}

function fmtDateFull(iso: string | null | undefined): string {
  if (!iso) return DASH;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso;
}

function fmtUnit(unit?: string): string {
  if (!unit) return '';
  return unit === '°' ? unit : ` ${unit}`;
}

function fmtValue(value: number, unit?: string): string {
  return `${fmtNum(value, 1)}${fmtUnit(unit)}`;
}

/* ── Дневник симптомов ─────────────────────────────────────────────────── */

export interface JointSymptomDraft {
  date: string;
  joint: string;
  pain: number;
  swelling?: number;
  stiffness?: number;
  romLeft?: number;
  romRight?: number;
  morningPain?: number;
  note?: string;
}

export interface JointDiarySheetProps {
  open: boolean;
  onClose: () => void;
  initial?: Partial<JointSymptomDraft>;
  joints?: { id: string; label: string }[];
  onSave: (draft: JointSymptomDraft) => void;
  redFlags?: { id: string; text: string; urgent: boolean }[];
}

interface DiaryFields {
  date: string;
  joint: string;
  pain: number;
  swelling: number;
  stiffness: number;
  morningPain: number;
  romLeft: number;
  romRight: number;
  note: string;
}

function buildDiaryFields(
  initial: Partial<JointSymptomDraft> | undefined,
  jointList: Array<{ id: string; label: string }>,
): DiaryFields {
  const num = (value: number | undefined, min: number, max: number, fallback = 0): number => {
    if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
    return clampValue(value, min, max);
  };
  return {
    date: initial?.date && initial.date.trim() ? initial.date : todayIso(),
    joint: initial?.joint && initial.joint.trim() ? initial.joint : jointList[0]?.id || 'shoulder',
    pain: num(initial?.pain, 0, 10),
    swelling: num(initial?.swelling, 0, 10),
    stiffness: num(initial?.stiffness, 0, 10),
    morningPain: num(initial?.morningPain, 0, 10),
    romLeft: num(initial?.romLeft, 0, 180),
    romRight: num(initial?.romRight, 0, 180),
    note: initial?.note || '',
  };
}

export const JointDiarySheet: React.FC<JointDiarySheetProps> = ({
  open,
  onClose,
  initial,
  joints,
  onSave,
  redFlags,
}) => {
  const uid = useId();
  const dateId = `${uid}-date`;
  const noteId = `${uid}-note`;
  const jointList = joints && joints.length > 0 ? joints : DEFAULT_JOINTS;
  const [fields, setFields] = useState<DiaryFields>(() => buildDiaryFields(initial, jointList));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFields(buildDiaryFields(initial, jointList));
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function update<K extends keyof DiaryFields>(key: K, value: DiaryFields[K]) {
    setFields((prev) => ({ ...prev, [key]: value }));
    if (error) setError(null);
  }

  const handleSave = () => {
    const dateTrim = fields.date.trim();
    if (!isValidIsoDate(dateTrim)) {
      setError('Укажите корректную дату');
      return;
    }
    if (typeof fields.pain !== 'number' || !Number.isFinite(fields.pain) || fields.pain < 0 || fields.pain > 10) {
      setError('Боль должна быть от 0 до 10');
      return;
    }
    const joint = fields.joint || jointList[0]?.id || 'shoulder';
    const draft: JointSymptomDraft = {
      date: dateTrim,
      joint,
      // Движок принимает только целую боль (0–10) — округляем здесь, иначе запись
      // с 2.5 молча отклонялась после закрытия листа.
      pain: Math.max(0, Math.min(10, Math.round(fields.pain))),
      swelling: clampValue(finiteOr(fields.swelling, 0), 0, 10),
      stiffness: clampValue(finiteOr(fields.stiffness, 0), 0, 10),
      morningPain: clampValue(finiteOr(fields.morningPain, 0), 0, 10),
      romLeft: clampValue(finiteOr(fields.romLeft, 0), 0, 180),
      romRight: clampValue(finiteOr(fields.romRight, 0), 0, 180),
    };
    const noteTrim = fields.note.trim();
    if (noteTrim) draft.note = noteTrim;
    setError(null);
    onSave(draft);
    onClose();
  };

  return (
    <InlineSheet open={open} onClose={onClose} title="Дневник симптомов" closeLabel="Закрыть">
      <div className="tstudio-joints-sheet">
        <p className="tstudio-joints-sheet-intro">
          Отметьте симптомы и подвижность сустава. Запись — наблюдение для динамики, не диагноз.
        </p>

        {redFlags && redFlags.length > 0 ? (
          <div className="tstudio-joints-redflags" role="group" aria-label="Тревожные признаки">
            {redFlags.map((flag) => (
              <Note key={flag.id} tone={flag.urgent ? 'danger' : 'warn'}>
                {flag.text}
              </Note>
            ))}
          </div>
        ) : null}

        <div className="tstudio-joints-group" role="group" aria-label="Сустав">
          <span className="tstudio-joints-group-label">Сустав</span>
          <div className="tstudio-joints-chips">
            {jointList.map((j) => {
              const selected = fields.joint === j.id;
              return (
                <button
                  key={j.id}
                  type="button"
                  className="tstudio-joints-chip"
                  aria-pressed={selected}
                  onClick={() => update('joint', j.id)}
                >
                  {j.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="tstudio-joints-form-grid">
          <Field label="Дата" htmlFor={dateId}>
            <input
              id={dateId}
              type="date"
              className="tstudio-input tstudio-joints-date"
              value={fields.date}
              onChange={(e) => update('date', e.target.value)}
            />
          </Field>

          <Field label="Боль" hint="0–10 — субъективная оценка">
            <div className="tstudio-joints-pain">
              <span className="tstudio-joints-pain-val" aria-hidden="true">
                {fmtNum(fields.pain, 1)}
              </span>
              <Stepper
                label="Боль"
                value={fields.pain}
                onChange={(v) => update('pain', v)}
                min={0}
                max={10}
                step={1}
                unit="/10"
              />
            </div>
          </Field>

          <Field label="Отёк" hint="0–10">
            <Stepper
              label="Отёк"
              value={fields.swelling}
              onChange={(v) => update('swelling', v)}
              min={0}
              max={10}
              step={1}
            />
          </Field>

          <Field label="Скованность" hint="0–10">
            <Stepper
              label="Скованность"
              value={fields.stiffness}
              onChange={(v) => update('stiffness', v)}
              min={0}
              max={10}
              step={1}
            />
          </Field>

          <Field label="Утренняя боль" hint="0–10">
            <Stepper
              label="Утренняя боль"
              value={fields.morningPain}
              onChange={(v) => update('morningPain', v)}
              min={0}
              max={10}
              step={1}
            />
          </Field>

          <Field label="ROM L" hint="0–180°">
            <Stepper
              label="ROM L"
              value={fields.romLeft}
              onChange={(v) => update('romLeft', v)}
              min={0}
              max={180}
              step={5}
              unit="°"
            />
          </Field>

          <Field label="ROM R" hint="0–180°">
            <Stepper
              label="ROM R"
              value={fields.romRight}
              onChange={(v) => update('romRight', v)}
              min={0}
              max={180}
              step={5}
              unit="°"
            />
          </Field>

          <div className="tstudio-joints-field-wide">
            <Field label="Заметка" htmlFor={noteId}>
              <textarea
                id={noteId}
                className="tstudio-joints-textarea"
                rows={3}
                value={fields.note}
                placeholder="Обстоятельства, характер ощущений, что помогает"
                onChange={(e) => update('note', e.target.value)}
              />
            </Field>
          </div>
        </div>

        {error ? (
          <p className="tstudio-joints-error" role="alert">
            {error}
          </p>
        ) : null}

        <Note>Это не диагноз — при острых симптомах обратитесь к врачу</Note>

        <div className="tstudio-joints-actions">
          <button type="button" className="tstudio-btn" data-kind="ghost" onClick={onClose}>
            Отмена
          </button>
          <button type="button" className="tstudio-btn" data-kind="primary" onClick={handleSave}>
            Сохранить
          </button>
        </div>
      </div>
    </InlineSheet>
  );
};

/* ── Карточка протокола ────────────────────────────────────────────────── */

export interface ProtocolExercise {
  name: string;
  sets: number;
  reps: string;
  tempo?: string;
  note?: string;
  /** id упражнения в EXERCISE_CATALOG_FULL для медиа (ExerciseMedia). */
  catalogId?: string;
}

export interface JointProtocol {
  id: string;
  title: string;
  joint: string;
  goal: string;
  level: string;
  frequencyPerWeek: number;
  description: string;
  exercises: ProtocolExercise[];
  regression?: string;
  progression?: string;
}

export interface ProtocolCardProps {
  protocol: JointProtocol;
  adherence?: { planned: number; done: number; pct: number; lastDone: string | null } | null;
  onMarkDone?: (protocolId: string) => void;
  onSchedule?: (protocolId: string) => void;
  doneToday?: boolean;
}

const PROTOCOL_EX_COLUMNS: LedgerColumn<ProtocolExercise>[] = [
  {
    key: 'media',
    label: 'Медиа',
    render: (ex) =>
      ex.catalogId ? (
        <span className="tstudio-joints-protocol-media">
          <ExerciseMedia exerciseId={ex.catalogId} exerciseName={ex.name} size={40} hideCaption />
        </span>
      ) : (
        DASH
      ),
  },
  { key: 'name', label: 'Упражнение', render: (ex) => ex.name },
  {
    key: 'setsReps',
    label: 'Подходы × повторы',
    align: 'right',
    render: (ex) => `${Number.isFinite(ex.sets) ? fmtNum(ex.sets, 0) : DASH}×${ex.reps || DASH}`,
  },
  { key: 'tempo', label: 'Темп', render: (ex) => ex.tempo || DASH },
  { key: 'note', label: 'Заметка', render: (ex) => ex.note || DASH },
];

function frequencyText(frequencyPerWeek: number): string {
  if (typeof frequencyPerWeek !== 'number' || !Number.isFinite(frequencyPerWeek) || frequencyPerWeek <= 0) {
    return DASH;
  }
  return ruCount(Math.round(frequencyPerWeek), RU_TIMES_PER_WEEK);
}

const GOAL_LABEL_RU: Record<string, string> = {
  prehab: 'Прехаб',
  rehab: 'Реабилитация',
  mobility: 'Мобильность',
};

const LEVEL_LABEL_RU: Record<string, string> = {
  beginner: 'Начальный',
  intermediate: 'Средний',
  advanced: 'Продвинутый',
};

function goalLabel(goal: string): string {
  return GOAL_LABEL_RU[goal] || goal;
}

function levelLabel(level: string): string {
  return LEVEL_LABEL_RU[level] || level;
}

function adherenceLine(adherence: ProtocolCardProps['adherence']): string {
  if (!adherence) return `Выполнение: ${DASH}`;
  const planned = Number.isFinite(adherence.planned) ? Math.max(0, Math.round(adherence.planned)) : 0;
  const done = Number.isFinite(adherence.done) ? Math.max(0, Math.round(adherence.done)) : 0;
  const pct = Number.isFinite(adherence.pct) ? adherence.pct : planned > 0 ? (done / planned) * 100 : 0;
  const last = adherence.lastDone ? fmtDateFull(adherence.lastDone) : DASH;
  return `Выполнение: ${done} из ${planned} (${fmtNum(pct, 1)}%) · последнее: ${last}`;
}

function reminderPressed(prefs: ProtocolReminderPrefs, protocolId: string): boolean {
  return prefs.enabled && prefs.protocolIds.includes(protocolId);
}

/** Пул протоколов для sync: библиотека (стабильные id), кастомный протокол — в конец. */
function reminderProtocolPool(protocol: JointProtocol): EngineJointProtocol[] {
  if (PROTOCOL_LIBRARY.some((p) => p.id === protocol.id)) return PROTOCOL_LIBRARY;
  const custom: EngineJointProtocol = {
    id: protocol.id,
    title: protocol.title,
    joint: 'general',
    goal: 'mobility',
    level: 'beginner',
    frequencyPerWeek: protocol.frequencyPerWeek,
    description: protocol.description,
    exercises: protocol.exercises.map((ex) => ({
      name: ex.name,
      sets: ex.sets,
      reps: ex.reps,
      ...(ex.tempo ? { tempo: ex.tempo } : {}),
      ...(ex.note ? { note: ex.note } : {}),
    })),
  };
  return [...PROTOCOL_LIBRARY, custom];
}

function reminderSyncText(res: ProtocolReminderSyncResult, enabled: boolean, action: 'on' | 'off'): string {
  if (!enabled) {
    return res.cancelled > 0 ? `Напоминания выключены · снято: ${res.cancelled}` : 'Напоминания выключены';
  }
  if (action === 'off' && res.scheduled > 0) {
    const shift = res.shifted > 0 ? ` · сдвинуто из тихих часов: ${res.shifted}` : '';
    return `Напоминания для протокола выключены · всего запланировано: ${res.scheduled}${shift}`;
  }
  if (res.scheduled > 0) {
    const shift = res.shifted > 0 ? ` · сдвинуто из тихих часов: ${res.shifted}` : '';
    return `Напоминания: ${res.scheduled} запланировано${shift}`;
  }
  return 'Напоминания не запланированы: локальные уведомления недоступны на этом устройстве (APK/desktop) или нет разрешения.';
}

export const ProtocolCard: React.FC<ProtocolCardProps> = ({
  protocol,
  adherence,
  onMarkDone,
  onSchedule,
  doneToday,
}) => {
  const titleId = useId();
  const done = !!doneToday;
  const exercises = protocol.exercises || [];
  const [reminderPrefs, setReminderPrefs] = useState<ProtocolReminderPrefs>(() => loadProtocolReminderPrefs());
  const [reminderBusy, setReminderBusy] = useState(false);
  const [reminderStatus, setReminderStatus] = useState<string | null>(null);
  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const reminding = reminderPressed(reminderPrefs, protocol.id);

  const handleToggleReminder = () => {
    if (reminderBusy) return;
    const current = loadProtocolReminderPrefs();
    const wasOn = reminderPressed(current, protocol.id);
    const protocolIds = wasOn
      ? current.protocolIds.filter((id) => id !== protocol.id)
      : [...current.protocolIds, protocol.id];
    const next: ProtocolReminderPrefs = {
      ...current,
      enabled: protocolIds.length > 0,
      protocolIds,
    };
    if (!saveProtocolReminderPrefsChecked(next)) {
      setReminderStatus('Не удалось сохранить настройки напоминаний: хранилище недоступно.');
      return;
    }
    setReminderPrefs(next);
    setReminderBusy(true);
    setReminderStatus('Обновляем напоминания…');
    void syncProtocolReminders(next, reminderProtocolPool(protocol), { quietPrefs: loadFeatureNotifyPrefs() })
      .then((res) => {
        if (!aliveRef.current) return;
        setReminderBusy(false);
        setReminderStatus(reminderSyncText(res, next.enabled, wasOn ? 'off' : 'on'));
      })
      .catch(() => {
        if (!aliveRef.current) return;
        setReminderBusy(false);
        setReminderStatus('Напоминания не обновлены: ошибка планировщика уведомлений.');
      });
  };

  return (
    <article className="tstudio-joints-protocol" aria-labelledby={titleId}>
      <header className="tstudio-joints-protocol-head">
        <h3 id={titleId} className="tstudio-joints-protocol-title">
          {protocol.title}
        </h3>
        <div className="tstudio-joints-protocol-tags">
          <StatusTag>Сустав: {jointLabel(protocol.joint)}</StatusTag>
          <StatusTag>Цель: {goalLabel(protocol.goal)}</StatusTag>
          <StatusTag>Уровень: {levelLabel(protocol.level)}</StatusTag>
          <StatusTag>Частота: {frequencyText(protocol.frequencyPerWeek)}</StatusTag>
        </div>
      </header>

      {protocol.description ? <p className="tstudio-joints-protocol-desc">{protocol.description}</p> : null}

      <p className="tstudio-joints-protocol-adherence">{adherenceLine(adherence)}</p>

      <div className="tstudio-joints-protocol-exercises">
        <h4 className="tstudio-joints-protocol-subtitle">Упражнения</h4>
        <LedgerTable
          ariaLabel={`Упражнения протокола: ${protocol.title}`}
          className="tstudio-joints-protocol-ledger"
          columns={PROTOCOL_EX_COLUMNS}
          rows={exercises}
          rowKey={(ex, i) => `${ex.name}-${i}`}
          empty="Упражнения не заданы"
        />
      </div>

      {protocol.regression || protocol.progression ? (
        <div className="tstudio-joints-protocol-lines">
          {protocol.regression ? (
            <p className="tstudio-joints-protocol-line">
              <b>Регрессия:</b> {protocol.regression}
            </p>
          ) : null}
          {protocol.progression ? (
            <p className="tstudio-joints-protocol-line">
              <b>Прогрессия:</b> {protocol.progression}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="tstudio-joints-protocol-actions">
        <button
          type="button"
          className="tstudio-btn"
          data-kind="primary"
          disabled={done}
          onClick={() => onMarkDone?.(protocol.id)}
        >
          {done ? 'Выполнено сегодня' : 'Отметить выполнено'}
        </button>
        <button type="button" className="tstudio-btn" onClick={() => onSchedule?.(protocol.id)}>
          В план недели
        </button>
        <button
          type="button"
          className="tstudio-btn tstudio-joints-protocol-remind"
          aria-pressed={reminding}
          disabled={reminderBusy}
          onClick={handleToggleReminder}
        >
          Напоминать
        </button>
      </div>

      {reminderStatus ? (
        <p className="tstudio-joints-protocol-reminder-status" role="status" aria-live="polite">
          {reminderStatus}
        </p>
      ) : null}

      <p className="tstudio-joints-protocol-note">Ориентир тренировочного плана, не диагноз.</p>
    </article>
  );
};

/* ── Библиотека протоколов (J-02): фильтры, медиа, план недели, напоминания ─ */

const PROTOCOL_JOINT_ORDER: string[] = [
  'shoulder',
  'elbow',
  'wrist',
  'spine',
  'hip',
  'knee',
  'ankle',
  'neck',
  'general',
];

const GOAL_FILTERS: Array<{ id: string; label: string }> = [
  { id: 'all', label: 'Все' },
  { id: 'prehab', label: 'Прехаб' },
  { id: 'rehab', label: 'Реабилитация' },
  { id: 'mobility', label: 'Мобильность' },
];

const LEVEL_FILTERS: Array<{ id: string; label: string }> = [
  { id: 'all', label: 'Все' },
  { id: 'beginner', label: 'Начальный' },
  { id: 'intermediate', label: 'Средний' },
];

type PlannerTarget = 'pl' | 'bb' | 'other';

function plannerMarker(): string {
  try {
    const w = typeof window !== 'undefined' ? (window as unknown as { __planner_source?: unknown }) : undefined;
    if (typeof w?.__planner_source === 'string' && w.__planner_source) return w.__planner_source;
  } catch {
    /* SSR / sandbox */
  }
  try {
    if (typeof localStorage !== 'undefined') return localStorage.getItem('he_training_planning_track') || '';
  } catch {
    /* storage */
  }
  return '';
}

/** Куда реально попадёт limiter-payload: ПЛ-ветка (авто/ручной ПЛ) или ББ/иной планировщик. */
function protocolPlanTarget(): PlannerTarget {
  const marker = plannerMarker();
  if (marker === 'bb' || marker === 'bb-auto') return 'bb';
  if (marker === '' || marker === 'pl' || marker === 'pl-auto' || marker === 'manual' || marker === 'intellectual') {
    return 'pl';
  }
  return 'other';
}

interface ProtocolLimiterProtocol {
  sets: number;
  reps: number;
  pct: number;
  rir: number;
  tempo?: string;
  rest?: string;
  holdSec?: number;
  note?: string;
}

interface ProtocolPlannerData {
  limiterExerciseMap: Record<string, string[]>;
  limiterProtocolMap: Record<string, { protocol: ProtocolLimiterProtocol; category: string }>;
  limiterDayMap: Record<string, number[]>;
}

function firstPositiveInt(text: string, fallback: number): number {
  const m = /\d+/.exec(text || '');
  if (!m) return fallback;
  const n = Number(m[0]);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : fallback;
}

/** Упражнение протокола → LimiterProtocol (sets/reps/tempo/note из протокола). */
function protocolExerciseToLimiter(ex: ProtocolExercise): ProtocolLimiterProtocol {
  const repText = String(ex.reps || '');
  const isHold = /(?:^|[\s\d])с(?:\s|$)|сек/i.test(repText);
  const amount = firstPositiveInt(repText, 10);
  const sets = Number.isFinite(ex.sets) && ex.sets > 0 ? Math.round(ex.sets) : 1;
  const out: ProtocolLimiterProtocol = {
    sets,
    reps: isHold ? 1 : amount,
    // Прехаб/мобильность — без штанги и %1RM: вес тела/резинка, внешняя нагрузка 0% ПМ.
    pct: 0,
    // Технический запас по умолчанию лимитер-моста (appendLimiterToPL), не медицинская норма.
    rir: 2,
  };
  if (isHold) out.holdSec = amount;
  if (ex.tempo) out.tempo = ex.tempo;
  if (ex.note) out.note = ex.note;
  return out;
}

/** День недели 1-based (1 = Пн … 7 = Вс) для ISO-даты; fallback — позиция в 7-дневном плане. */
function weekdayOneBased(iso: string, fallback: number): number {
  const d = parseLocalIsoDate(iso);
  if (!d) return fallback;
  return ((d.getDay() + 6) % 7) + 1;
}

/** Сколько календарных недель покрывают даты плана (от раннейшей до позднейшей). */
function protocolWeekSpan(dates: string[]): number {
  const days = dates
    .map((iso) => parseLocalIsoDate(iso))
    .filter((d): d is Date => !!d)
    .map((d) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000))
    .sort((a, b) => a - b);
  if (days.length === 0) return 1;
  return Math.floor((days[days.length - 1] - days[0]) / 7) + 1;
}

/**
 * Недельный план протокола → корректный limiter-payload для ПЛ-планировщика:
 * ключ на упражнение×дату (`joint|protocol|id|exIdx|YYYY-MM-DD`), протокол в
 * `limiterProtocolMap` (без него `appendLimiterToPL` молча пропускает), а
 * размещение в ПЛ идёт ПО ДАТЕ из ключа: неделя — смещение от раннейшей даты
 * payload / 7, день — по `dayOfWeek` дня или порядку дат внутри недели.
 * `limiterDayMap` — совместимый 1-based день недели (1 = Пн … 7 = Вс) для
 * легаси-потребителей; ветка с датой его не использует.
 */
function buildProtocolPlannerData(protocol: JointProtocol): {
  data: ProtocolPlannerData;
  dates: string[];
  exerciseCount: number;
} {
  const data: ProtocolPlannerData = { limiterExerciseMap: {}, limiterProtocolMap: {}, limiterDayMap: {} };
  const exercises = Array.isArray(protocol.exercises) ? protocol.exercises : [];
  const dates: string[] = [];
  if (exercises.length === 0) return { data, dates, exerciseCount: 0 };
  const plan = buildWeeklyProtocolPlan([protocol.id]);
  plan.forEach((day, dayIndex) => {
    if (!day.protocolIds.includes(protocol.id)) return;
    dates.push(day.date);
    exercises.forEach((ex, exIndex) => {
      const key = `${protocol.joint}|protocol|${protocol.id}|${exIndex}|${day.date}`;
      data.limiterExerciseMap[key] = [ex.name];
      data.limiterProtocolMap[key] = { protocol: protocolExerciseToLimiter(ex), category: 'protocol' };
      data.limiterDayMap[key] = [weekdayOneBased(day.date, dayIndex + 1)];
    });
  });
  return { data, dates, exerciseCount: exercises.length };
}

export interface ProtocolLibrarySectionProps {
  /** Текущий выбранный сустав студии — стартовый фильтр библиотеки. */
  joint: string;
}

export const ProtocolLibrarySection: React.FC<ProtocolLibrarySectionProps> = ({ joint }) => {
  const initialJoint = PROTOCOL_JOINT_ORDER.includes(joint) ? joint : 'all';
  const [jointFilter, setJointFilter] = useState<string>(initialJoint);
  const [goalFilter, setGoalFilter] = useState<string>('all');
  const [levelFilter, setLevelFilter] = useState<string>('all');
  const [tick, setTick] = useState(0);
  const [scheduleStatus, setScheduleStatus] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setJointFilter(PROTOCOL_JOINT_ORDER.includes(joint) ? joint : 'all');
  }, [joint]);

  const jointOptions = useMemo(() => {
    const present = new Set(PROTOCOL_LIBRARY.map((p) => p.joint));
    return PROTOCOL_JOINT_ORDER.filter((j) => present.has(j));
  }, []);

  const visible = useMemo(
    () =>
      PROTOCOL_LIBRARY.filter(
        (p) =>
          (jointFilter === 'all' || p.joint === jointFilter) &&
          (goalFilter === 'all' || p.goal === goalFilter) &&
          (levelFilter === 'all' || p.level === levelFilter),
      ),
    [jointFilter, goalFilter, levelFilter],
  );
  // tick перерисовывает карточки после отметки выполнения (журнал читается в рендере).
  void tick;

  const handleMarkDone = (protocolId: string) => {
    const saved = saveProtocolCompletion({ date: localIsoDate(), protocolId, done: true });
    if (!saved) {
      setScheduleStatus({
        tone: 'error',
        text: 'Не удалось сохранить отметку выполнения: хранилище недоступно — запись не подтверждена.',
      });
      return;
    }
    setScheduleStatus(null);
    setTick((t) => t + 1);
  };

  const handleSchedule = (protocolId: string) => {
    const protocol = PROTOCOL_LIBRARY.find((p) => p.id === protocolId);
    if (!protocol) {
      setScheduleStatus({ tone: 'error', text: `Не применено — протокол «${protocolId}» не найден в библиотеке.` });
      return;
    }
    const target = protocolPlanTarget();
    if (target === 'bb') {
      setScheduleStatus({
        tone: 'error',
        text: 'Не применено — в ББ-плане лимитер-мост не добавляет упражнения протокола: перенесите их в план вручную.',
      });
      return;
    }
    if (target === 'other') {
      setScheduleStatus({
        tone: 'error',
        text: 'Не применено — этот планировщик не принимает протоколы прехаба (они добавляются в ПЛ-план).',
      });
      return;
    }
    const { data, dates, exerciseCount } = buildProtocolPlannerData(protocol);
    if (dates.length === 0 || exerciseCount === 0) {
      setScheduleStatus({ tone: 'error', text: 'Не применено — у протокола нет упражнений для плана.' });
      return;
    }
    const label = `Протокол «${protocol.title}»: ${exerciseCount} упр. на ${dates.length} дн.`;
    try {
      applyToPlanner({ kind: 'limiter', label, data });
    } catch {
      setScheduleStatus({ tone: 'error', text: 'Не удалось отправить протокол в план — не применено.' });
      return;
    }
    const stored = getPlannerApply();
    const storedData =
      stored && stored.kind === 'limiter' ? (stored.data as Partial<ProtocolPlannerData> | undefined) : undefined;
    const storedKeys = storedData?.limiterProtocolMap ? Object.keys(storedData.limiterProtocolMap).length : 0;
    if (!stored || stored.kind !== 'limiter' || stored.label !== label || storedKeys === 0) {
      setScheduleStatus({
        tone: 'error',
        text: 'Не удалось сохранить запрос в план (хранилище недоступно) — не применено.',
      });
      return;
    }
    const weeks = protocolWeekSpan(dates);
    setScheduleStatus({
      tone: 'ok',
      text: `Запрос в план отправлен: ${dates.length} дн. × ${exerciseCount} упр. на ${weeks} нед. — подтвердите применение в баннере ПЛ-планировщика (ПЛ: по датам, дни/недели; в ББ-плане мост упражнения не добавляет).`,
    });
  };

  const today = localIsoDate();

  return (
    <Worksheet
      label="Протоколы"
      desc="Прехаб и мобильность: медиа, sets/reps/tempo/частота, план недели, журнал и напоминания"
    >
      <div className="tstudio-joints-library">
        <div className="tstudio-joints-library-filters">
          <div className="tstudio-joints-filter-group" role="group" aria-label="Сустав">
            <span className="tstudio-joints-filter-label">Сустав</span>
            <div className="tstudio-joints-chips">
              <button
                type="button"
                className="tstudio-joints-chip"
                aria-pressed={jointFilter === 'all'}
                onClick={() => setJointFilter('all')}
              >
                Все суставы
              </button>
              {jointOptions.map((j) => (
                <button
                  key={j}
                  type="button"
                  className="tstudio-joints-chip"
                  aria-pressed={jointFilter === j}
                  onClick={() => setJointFilter(j)}
                >
                  {jointLabel(j)}
                </button>
              ))}
            </div>
          </div>
          <div className="tstudio-joints-filter-group" role="group" aria-label="Цель">
            <span className="tstudio-joints-filter-label">Цель</span>
            <div className="tstudio-joints-chips">
              {GOAL_FILTERS.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  className="tstudio-joints-chip"
                  aria-pressed={goalFilter === g.id}
                  onClick={() => setGoalFilter(g.id)}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>
          <div className="tstudio-joints-filter-group" role="group" aria-label="Уровень">
            <span className="tstudio-joints-filter-label">Уровень</span>
            <div className="tstudio-joints-chips">
              {LEVEL_FILTERS.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  className="tstudio-joints-chip"
                  aria-pressed={levelFilter === l.id}
                  onClick={() => setLevelFilter(l.id)}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {scheduleStatus ? (
          <p className="tstudio-joints-library-status" data-tone={scheduleStatus.tone} role="status" aria-live="polite">
            {scheduleStatus.text}
          </p>
        ) : null}

        {visible.length === 0 ? (
          <EmptyState title="Нет протоколов под фильтр" hint="Смените сустав, цель или уровень." />
        ) : (
          visible.map((p) => {
            const adh = protocolAdherence(p.id);
            return (
              <ProtocolCard
                key={p.id}
                protocol={p}
                adherence={adh}
                doneToday={adh.lastDone === today}
                onMarkDone={handleMarkDone}
                onSchedule={handleSchedule}
              />
            );
          })
        )}

        <div className="tstudio-joints-routine" data-joints-routine="1" aria-label="Плеер рутины мобильности">
          <MobilityRoutinePlayer />
        </div>

        <PostureReminderCard />
        <RehabPlanBlock />
      </div>
    </Worksheet>
  );
};

/* ── Осанка: напоминание «сядь ровно» (D-15, без камеры) ────────────────── */

function padHm(value: number): string {
  return String(value).padStart(2, '0');
}

function formatHm(date: Date | null | undefined): string {
  if (!date || !Number.isFinite(date.getTime())) return DASH;
  return `${padHm(date.getHours())}:${padHm(date.getMinutes())}`;
}

export const PostureReminderCard: React.FC = () => {
  const uid = useId();
  const titleId = `${uid}-posture-title`;
  const quietStartId = `${uid}-quiet-start`;
  const quietEndId = `${uid}-quiet-end`;
  const [state, setState] = useState<PostureReminderState>(() => loadPostureReminderState());
  const [bannerOpen, setBannerOpen] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const bannerOpenRef = useRef(bannerOpen);
  bannerOpenRef.current = bannerOpen;

  const commit = (next: PostureReminderState): boolean => {
    const clean = sanitizePostureReminderState(next);
    stateRef.current = clean;
    setState(clean);
    return savePostureReminderState(clean);
  };

  useEffect(() => {
    if (!state.enabled) return;
    const tick = () => {
      if (bannerOpenRef.current) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const now = new Date();
      const cur = stateRef.current;
      if (!shouldShowPostureReminder(now, cur, cur.lastShownAt ?? null, cur.snoozedUntil ?? null)) return;
      const next: PostureReminderState = { ...cur, lastShownAt: now.getTime() };
      delete next.snoozedUntil;
      savePostureReminderState(next);
      stateRef.current = next;
      setState(next);
      setBannerOpen(true);
    };
    const timer = window.setInterval(tick, 30_000);
    return () => window.clearInterval(timer);
  }, [state.enabled]);

  const toggleEnabled = () => {
    const next: PostureReminderState = { ...stateRef.current, enabled: !stateRef.current.enabled };
    if (!next.enabled) {
      delete next.snoozedUntil;
      setBannerOpen(false);
    }
    const saved = commit(next);
    setStatus(saved ? null : 'Не удалось сохранить настройки: хранилище недоступно.');
  };

  const selectEvery = (min: number) => {
    commit({ ...stateRef.current, everyMin: min });
    setStatus(null);
  };

  const changeQuiet = (key: 'quietStart' | 'quietEnd', raw: string) => {
    if (!isValidPostureQuietTime(raw)) return;
    commit({ ...stateRef.current, [key]: raw });
    setStatus(null);
  };

  const checkNow = () => {
    const now = new Date();
    const next: PostureReminderState = { ...stateRef.current, lastShownAt: now.getTime() };
    delete next.snoozedUntil;
    commit(next);
    setBannerOpen(true);
    setStatus(`Проверка выполнена в ${formatHm(now)}: показана подсказка.`);
  };

  const acknowledge = () => {
    const next: PostureReminderState = { ...stateRef.current };
    delete next.snoozedUntil;
    commit(next);
    setBannerOpen(false);
    setStatus('Принято: следующее напоминание — по расписанию.');
  };

  const snooze = () => {
    const until = snoozePostureReminder(new Date(), POSTURE_REMINDER_DEFAULT_SNOOZE_MIN);
    commit({ ...stateRef.current, snoozedUntil: until.getTime() });
    setBannerOpen(false);
    setStatus(`Отложено на ${POSTURE_REMINDER_DEFAULT_SNOOZE_MIN} мин — до ${formatHm(until)}.`);
  };

  return (
    <section className="tstudio-joints-posture" data-joints-posture="1" aria-labelledby={titleId}>
      <header className="tstudio-joints-posture-head">
        <h3 id={titleId} className="tstudio-joints-posture-title">
          Осанка: напоминание «сядь ровно»
        </h3>
        <StatusTag tone={state.enabled ? 'signal' : 'neutral'}>{state.enabled ? 'Включено' : 'Выключено'}</StatusTag>
      </header>
      <p className="tstudio-joints-posture-desc">
        Локальная подсказка внутри открытого приложения: без камеры и без уведомлений ОС. Короткая микро-пауза за
        рабочим столом.
      </p>

      <div className="tstudio-joints-posture-controls">
        <button
          type="button"
          className="tstudio-btn"
          data-kind={state.enabled ? 'primary' : undefined}
          data-posture-toggle="1"
          aria-pressed={state.enabled}
          onClick={toggleEnabled}
        >
          {state.enabled ? 'Напоминание: вкл' : 'Напоминание: выкл'}
        </button>
        <button type="button" className="tstudio-btn" data-posture-check="1" onClick={checkNow}>
          Проверить сейчас
        </button>
      </div>

      <div className="tstudio-joints-group" role="group" aria-label="Интервал напоминания">
        <span className="tstudio-joints-group-label">Интервал: каждые {state.everyMin} мин</span>
        <div className="tstudio-joints-chips">
          {POSTURE_REMINDER_EVERY_OPTIONS_MIN.map((min) => (
            <button
              key={min}
              type="button"
              className="tstudio-joints-chip"
              data-posture-every={min}
              aria-pressed={state.everyMin === min}
              onClick={() => selectEvery(min)}
            >
              {min} мин
            </button>
          ))}
        </div>
      </div>

      <div className="tstudio-joints-quiet-grid">
        <Field label="Тихие часы: с" htmlFor={quietStartId}>
          <input
            id={quietStartId}
            type="time"
            className="tstudio-input tstudio-joints-time"
            data-posture-quiet="start"
            value={state.quietStart || ''}
            onChange={(e) => changeQuiet('quietStart', e.target.value)}
          />
        </Field>
        <Field label="Тихие часы: до" htmlFor={quietEndId} hint="Одинаковое время — тихие часы выключены">
          <input
            id={quietEndId}
            type="time"
            className="tstudio-input tstudio-joints-time"
            data-posture-quiet="end"
            value={state.quietEnd || ''}
            onChange={(e) => changeQuiet('quietEnd', e.target.value)}
          />
        </Field>
      </div>

      {bannerOpen ? (
        <div className="tstudio-joints-posture-banner" data-posture-banner="1" role="status" aria-live="polite">
          <p className="tstudio-joints-posture-banner-title">Сядь ровно — микро-пауза</p>
          <p className="tstudio-joints-posture-banner-tip">{POSTURE_REMINDER_TIP_RU}</p>
          <div className="tstudio-joints-posture-banner-actions">
            <button type="button" className="tstudio-btn" data-kind="primary" onClick={acknowledge}>
              Понятно
            </button>
            <button type="button" className="tstudio-btn" onClick={snooze}>
              Отложить на {POSTURE_REMINDER_DEFAULT_SNOOZE_MIN} мин
            </button>
          </div>
        </div>
      ) : null}

      {status ? (
        <p className="tstudio-joints-posture-status" role="status" aria-live="polite">
          {status}
        </p>
      ) : null}

      <Note tone="warn">
        Бытовое напоминание, не диагноз и не лечение. При боли или дискомфорте остановитесь и обратитесь к врачу.
        Проверка идёт раз в 30 секунд, пока приложение открыто.
      </Note>
    </section>
  );
};

/* ── ЛФК: 4-недельный шаблон (D-15) ─────────────────────────────────────── */

const REHAB_LEVEL_OPTIONS: Array<{ id: RehabLevel; label: string }> = REHAB_LEVELS.map((id) => ({
  id,
  label: REHAB_LEVEL_LABEL_RU[id],
}));

const REHAB_REGION_OPTIONS: Array<{ id: RehabRegion; label: string }> = REHAB_REGIONS.map((id) => ({
  id,
  label: REHAB_REGION_LABEL_RU[id],
}));

function rehabItemAmount(item: RehabPlanItem): string {
  if (typeof item.holdSec === 'number') return `${item.sets ?? 1} × ${item.holdSec} с`;
  if (item.reps) return `${item.sets ?? 1} × ${item.reps}`;
  return '';
}

export const RehabPlanBlock: React.FC = () => {
  const uid = useId();
  const titleId = `${uid}-rehab-title`;
  const startId = `${uid}-rehab-start`;
  const [level, setLevel] = useState<RehabLevel>('gentle');
  const [region, setRegion] = useState<RehabRegion>('back');
  const [startDate, setStartDate] = useState<string>(() => localIsoDate());
  const [plan, setPlan] = useState<RehabPlan | null>(null);
  const [activeWeek, setActiveWeek] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const buildPlan = () => {
    const date = startDate.trim();
    if (!isIsoDate(date)) {
      setError('Укажите корректную дату старта');
      setPlan(null);
      setStatus(null);
      return;
    }
    setError(null);
    setStatus(null);
    const next = buildRehabPlan4Week({ level, region, startDate: date });
    setPlan(next);
    setActiveWeek(1);
  };

  const copyPlan = () => {
    if (!plan) return;
    const text = rehabPlanToText(plan);
    void copyOrShareText(text, 'План ЛФК на 4 недели')
      .then((outcome) => {
        if (!aliveRef.current) return;
        if (outcome === 'failed') setStatus('Не удалось скопировать текст: буфер обмена недоступен.');
        else if (outcome === 'shared') setStatus('Открыт диалог «Поделиться» с текстом плана.');
        else setStatus('Текст плана скопирован в буфер обмена.');
      })
      .catch(() => {
        if (aliveRef.current) setStatus('Не удалось скопировать текст: буфер обмена недоступен.');
      });
  };

  const active = plan ? plan.weeks.find((w) => w.week === activeWeek) || plan.weeks[0] : null;
  const activeWeekNumber = active?.week ?? 1;
  const allCautions = plan ? Array.from(new Set(plan.weeks.flatMap((w) => w.cautions))) : [];

  return (
    <section className="tstudio-joints-rehab" data-rehab-plan="1" aria-labelledby={titleId}>
      <header className="tstudio-joints-rehab-head">
        <h3 id={titleId} className="tstudio-joints-rehab-title">
          ЛФК: 4 недели
        </h3>
        <StatusTag>
          {REHAB_LEVEL_LABEL_RU[level]} · {REHAB_REGION_LABEL_RU[region]}
        </StatusTag>
      </header>
      <p className="tstudio-joints-rehab-desc">
        Шаблон самостоятельных занятий: 4 недели, 3 тренировки в неделю с днями отдыха между ними. Общий ориентир, не
        диагноз и не лечение.
      </p>

      <div className="tstudio-joints-group" role="group" aria-label="Уровень ЛФК">
        <span className="tstudio-joints-group-label">Уровень</span>
        <div className="tstudio-joints-chips">
          {REHAB_LEVEL_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className="tstudio-joints-chip"
              data-rehab-level={opt.id}
              aria-pressed={level === opt.id}
              onClick={() => setLevel(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="tstudio-joints-group" role="group" aria-label="Область ЛФК">
        <span className="tstudio-joints-group-label">Область</span>
        <div className="tstudio-joints-chips">
          {REHAB_REGION_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className="tstudio-joints-chip"
              data-rehab-region={opt.id}
              aria-pressed={region === opt.id}
              onClick={() => setRegion(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="tstudio-joints-rehab-build">
        <Field label="Дата старта" htmlFor={startId}>
          <input
            id={startId}
            type="date"
            className="tstudio-input tstudio-joints-date"
            data-rehab-start="1"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              if (error) setError(null);
            }}
          />
        </Field>
        <button type="button" className="tstudio-btn" data-kind="primary" data-rehab-build="1" onClick={buildPlan}>
          Построить план
        </button>
      </div>

      {error ? (
        <p className="tstudio-joints-error" role="alert">
          {error}
        </p>
      ) : null}

      {!plan ? (
        <p className="tstudio-joints-rehab-empty">
          Выберите уровень и область, укажите дату старта и нажмите «Построить план».
        </p>
      ) : (
        <div className="tstudio-joints-rehab-result">
          <div className="tstudio-joints-rehab-meta">
            <p className="tstudio-joints-rehab-plan-name">{plan.name}</p>
            <p className="tstudio-joints-rehab-period">
              Период: {fmtDateFull(plan.startDate)} — {fmtDateFull(plan.endDate)} · {REHAB_PLAN_WEEKS} нед. × 7 дн.
            </p>
          </div>

          <div className="tstudio-joints-rehab-weeks" role="group" aria-label="Недели плана">
            {plan.weeks.map((week) => {
              const expanded = activeWeekNumber === week.week;
              return (
                <button
                  key={week.week}
                  type="button"
                  className="tstudio-joints-chip"
                  data-rehab-week-btn={week.week}
                  aria-expanded={expanded}
                  aria-controls={`${uid}-rehab-week-${week.week}`}
                  onClick={() => setActiveWeek(week.week)}
                >
                  Неделя {week.week}
                </button>
              );
            })}
          </div>

          {active ? (
            <div
              className="tstudio-joints-rehab-panel"
              id={`${uid}-rehab-week-${active.week}`}
              data-rehab-week={active.week}
            >
              <p className="tstudio-joints-rehab-focus">
                <b>
                  Неделя {active.week} из {REHAB_PLAN_WEEKS}:
                </b>{' '}
                {active.focus}
              </p>
              <ol className="tstudio-joints-rehab-days">
                {active.days.map((day) => {
                  const date = rehabPlanDayDate(plan.startDate, active.week, day.day);
                  return (
                    <li key={day.day} className="tstudio-joints-rehab-day" data-rest={day.rest ? 'true' : 'false'}>
                      <div className="tstudio-joints-rehab-day-head">
                        <span className="tstudio-joints-rehab-day-title">{day.title}</span>
                        <span className="tstudio-joints-rehab-day-date">{fmtDateFull(date)}</span>
                      </div>
                      {day.rest ? (
                        <p className="tstudio-joints-rehab-rest">Без силовых упражнений — восстановление.</p>
                      ) : (
                        <ul className="tstudio-joints-rehab-items">
                          {day.items.map((item, i) => (
                            <li key={`${item.name}-${i}`} className="tstudio-joints-rehab-item">
                              <span className="tstudio-joints-rehab-item-name">{item.name}</span>
                              <span className="tstudio-joints-rehab-item-amount">{rehabItemAmount(item)}</span>
                              {item.note ? <span className="tstudio-joints-rehab-item-note">{item.note}</span> : null}
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>
          ) : null}

          <div className="tstudio-joints-rehab-cautions">
            <h4 className="tstudio-joints-rehab-subtitle">Меры предосторожности</h4>
            <ul>
              {allCautions.map((caution) => (
                <li key={caution}>{caution}</li>
              ))}
            </ul>
          </div>

          <div className="tstudio-joints-rehab-actions">
            <button type="button" className="tstudio-btn" data-rehab-copy="1" onClick={copyPlan}>
              Скопировать текст
            </button>
          </div>

          {status ? (
            <p className="tstudio-joints-rehab-status" role="status" aria-live="polite">
              {status}
            </p>
          ) : null}

          <Note tone="warn">{plan.disclaimer}</Note>
        </div>
      )}

      <p className="tstudio-joints-rehab-note">
        При усилении боли прекратить и обратиться к врачу. План работает без сети, данные не покидают устройство.
      </p>
    </section>
  );
};

/* ── Батарея тестов ────────────────────────────────────────────────────── */

export interface TestBatteryTest {
  id: string;
  name: string;
  joint: string;
  unit: string;
  description?: string;
}

export interface TestBatteryResult {
  date: string;
  joint: string;
  testId: string;
  value: number;
  unit?: string;
  side?: 'L' | 'R' | 'bilateral';
}

export interface TestBatteryTableProps {
  tests: TestBatteryTest[];
  results?: TestBatteryResult[];
  onSaveResult?: (r: {
    date: string;
    joint: string;
    testId: string;
    value: number;
    unit?: string;
    side?: 'L' | 'R' | 'bilateral';
  }) => void;
  onExplain?: () => void;
}

type SideKey = 'L' | 'R' | 'bilateral';

const SIDE_LABEL: Record<SideKey, string> = {
  L: 'L',
  R: 'R',
  bilateral: 'Двусторонне',
};

const SIDE_ORDER: SideKey[] = ['L', 'R', 'bilateral'];

function sideOf(r: TestBatteryResult): SideKey {
  return r.side === 'L' || r.side === 'R' ? r.side : 'bilateral';
}

function sortResultsAsc(list: TestBatteryResult[]): TestBatteryResult[] {
  return list
    .map((r, i) => ({ r, i }))
    .sort((a, b) => (a.r.date || '').localeCompare(b.r.date || '') || a.i - b.i)
    .map(({ r }) => r);
}

function resultsOfTest(testId: string, results: TestBatteryResult[] | undefined): TestBatteryResult[] {
  if (!results || results.length === 0) return [];
  return sortResultsAsc(results.filter((r) => r.testId === testId));
}

function resultsDesc(list: TestBatteryResult[]): TestBatteryResult[] {
  return list
    .map((r, i) => ({ r, i }))
    .sort((a, b) => (b.r.date || '').localeCompare(a.r.date || '') || a.i - b.i)
    .map(({ r }) => r);
}

function bucketEntries(sorted: TestBatteryResult[], key: SideKey): TestBatteryResult[] {
  return sorted.filter((r) => sideOf(r) === key);
}

function bucketDelta(sorted: TestBatteryResult[], key: SideKey): number | null {
  const list = bucketEntries(sorted, key);
  if (list.length < 2) return null;
  const last = list[list.length - 1];
  const prev = list[list.length - 2];
  if (!Number.isFinite(last.value) || !Number.isFinite(prev.value)) return null;
  return last.value - prev.value;
}

function retestDeltaText(sorted: TestBatteryResult[]): string {
  const bilateral = bucketDelta(sorted, 'bilateral');
  const left = bucketDelta(sorted, 'L');
  const right = bucketDelta(sorted, 'R');
  const parts: Array<{ label: string | null; value: number }> = [];
  if (bilateral != null) parts.push({ label: null, value: bilateral });
  if (left != null) parts.push({ label: 'L', value: left });
  if (right != null) parts.push({ label: 'R', value: right });
  if (parts.length === 0) return 'нет пары';
  if (parts.length === 1) return `Δ ${fmtSignedDelta(parts[0].value)}`;
  return parts
    .map((part) => (part.label ? `Δ ${part.label} ${fmtSignedDelta(part.value)}` : `Δ ${fmtSignedDelta(part.value)}`))
    .join(' · ');
}

function symmetryLine(sorted: TestBatteryResult[]): string | null {
  const lefts = bucketEntries(sorted, 'L');
  const rights = bucketEntries(sorted, 'R');
  const l = lefts[lefts.length - 1];
  const r = rights[rights.length - 1];
  if (!l || !r) return null;
  if (!Number.isFinite(l.value) || !Number.isFinite(r.value)) return null;
  const maxAbs = Math.max(Math.abs(l.value), Math.abs(r.value));
  const pct = maxAbs > 0 ? (Math.abs(l.value - r.value) / maxAbs) * 100 : 0;
  return `L ${fmtNum(l.value)} · R ${fmtNum(r.value)} · разница ${fmtNum(pct, 1)}%`;
}

function latestResultText(sorted: TestBatteryResult[], test: TestBatteryTest): string {
  if (sorted.length === 0) return DASH;
  const lastDate = sorted[sorted.length - 1].date;
  const bySide: Partial<Record<SideKey, TestBatteryResult>> = {};
  for (const r of sorted) {
    if (r.date === lastDate) bySide[sideOf(r)] = r;
  }
  const parts: string[] = [];
  if (bySide.L) parts.push(`L ${fmtValue(bySide.L.value, bySide.L.unit || test.unit)}`);
  if (bySide.R) parts.push(`R ${fmtValue(bySide.R.value, bySide.R.unit || test.unit)}`);
  if (bySide.bilateral) parts.push(fmtValue(bySide.bilateral.value, bySide.bilateral.unit || test.unit));
  return parts.join(' · ');
}

export const TestBatteryTable: React.FC<TestBatteryTableProps> = ({ tests, results, onSaveResult, onExplain }) => {
  const uid = useId();
  const dateId = `${uid}-date`;
  const [jointFilter, setJointFilter] = useState<string>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [date, setDate] = useState<string>(() => todayIso());
  const [value, setValue] = useState<number>(0);
  const [side, setSide] = useState<SideKey>('bilateral');
  const [error, setError] = useState<string | null>(null);

  const jointList = useMemo(() => {
    const out: string[] = [];
    for (const t of tests) {
      if (t.joint && !out.includes(t.joint)) out.push(t.joint);
    }
    return out;
  }, [tests]);

  const activeFilter = jointFilter === 'all' || jointList.includes(jointFilter) ? jointFilter : 'all';
  const visibleTests = activeFilter === 'all' ? tests : tests.filter((t) => t.joint === activeFilter);
  const activeTest = visibleTests.find((t) => t.id === selectedId) || visibleTests[0] || null;
  const activeTestId = activeTest?.id || null;

  useEffect(() => {
    setError(null);
    setValue(0);
  }, [activeTestId]);

  const pickFilter = (next: string) => {
    setJointFilter(next);
    setSelectedId(null);
    setError(null);
  };

  const handleSave = () => {
    if (!activeTest) return;
    const dateTrim = date.trim();
    if (!isValidIsoDate(dateTrim)) {
      setError('Укажите корректную дату');
      return;
    }
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      setError('Введите числовое значение');
      return;
    }
    if (value < 0) {
      setError('Значение теста не может быть отрицательным');
      return;
    }
    if (!onSaveResult) return;
    setError(null);
    onSaveResult({
      date: dateTrim,
      joint: activeTest.joint,
      testId: activeTest.id,
      value,
      side,
    });
  };

  if (tests.length === 0) {
    return (
      <section className="tstudio-joints-tests" aria-label="Батарея тестов">
        <EmptyState
          title="Нет тестов в батарее"
          hint="Добавьте тесты подвижности и силы — результаты, ретест и симметрия появятся здесь."
        />
        {onExplain ? (
          <div className="tstudio-joints-tests-head">
            <button type="button" className="tstudio-btn" onClick={onExplain}>
              Как читать тесты
            </button>
          </div>
        ) : null}
      </section>
    );
  }

  const columns: LedgerColumn<TestBatteryTest>[] = [
    {
      key: 'name',
      label: 'Тест',
      render: (t) => (
        <button
          type="button"
          className="tstudio-joints-test-btn"
          aria-pressed={activeTest?.id === t.id}
          onClick={(e) => {
            e.stopPropagation();
            setSelectedId(t.id);
          }}
        >
          {t.name}
        </button>
      ),
    },
    { key: 'joint', label: 'Сустав', render: (t) => jointLabel(t.joint) },
    {
      key: 'latest',
      label: 'Последний результат',
      align: 'right',
      render: (t) => {
        const sorted = resultsOfTest(t.id, results);
        return sorted.length > 0 ? latestResultText(sorted, t) : DASH;
      },
    },
    {
      key: 'delta',
      label: 'Δ',
      align: 'right',
      render: (t) => {
        const sorted = resultsOfTest(t.id, results);
        return sorted.length > 0 ? retestDeltaText(sorted) : DASH;
      },
    },
  ];

  const activeResults = activeTest ? resultsOfTest(activeTest.id, results) : [];
  const activeDeltaText = retestDeltaText(activeResults);
  const activeDeltaEmpty = activeDeltaText === 'нет пары';
  const activeSymmetry = symmetryLine(activeResults);
  const activeHistory = resultsDesc(activeResults);

  return (
    <section className="tstudio-joints-tests" aria-label="Батарея тестов">
      <div className="tstudio-joints-tests-head">
        <div className="tstudio-joints-filters" role="group" aria-label="Фильтр по суставу">
          <button
            type="button"
            className="tstudio-joints-chip"
            aria-pressed={activeFilter === 'all'}
            onClick={() => pickFilter('all')}
          >
            Все
          </button>
          {jointList.map((joint) => (
            <button
              key={joint}
              type="button"
              className="tstudio-joints-chip"
              aria-pressed={activeFilter === joint}
              onClick={() => pickFilter(joint)}
            >
              {jointLabel(joint)}
            </button>
          ))}
        </div>
        {onExplain ? (
          <button type="button" className="tstudio-btn" onClick={onExplain}>
            Как читать тесты
          </button>
        ) : null}
      </div>

      <LedgerTable
        ariaLabel="Батарея тестов"
        columns={columns}
        rows={visibleTests}
        rowKey={(t) => t.id}
        activeKey={activeTest?.id}
        onRowClick={(t) => setSelectedId(t.id)}
        empty="Нет тестов для выбранного сустава"
      />

      {activeTest ? (
        <div className="tstudio-joints-detail">
          <div className="tstudio-joints-detail-head">
            <h3 className="tstudio-joints-detail-title">{activeTest.name}</h3>
            <StatusTag>{jointLabel(activeTest.joint)}</StatusTag>
            {activeTest.unit ? <StatusTag>Единица: {activeTest.unit}</StatusTag> : null}
          </div>
          {activeTest.description ? <p className="tstudio-joints-detail-desc">{activeTest.description}</p> : null}

          <div className="tstudio-joints-detail-metrics">
            <p className="tstudio-joints-metric-line">
              <span className="tstudio-joints-metric-k">Δ ретеста:</span>
              <span className="tstudio-joints-delta" data-empty={activeDeltaEmpty ? 'true' : undefined}>
                {activeDeltaText}
              </span>
            </p>
            {activeSymmetry ? <p className="tstudio-joints-symmetry">{activeSymmetry}</p> : null}
          </div>

          <div>
            <h4 className="tstudio-joints-subtitle">История результатов</h4>
            {activeHistory.length === 0 ? (
              <p className="tstudio-joints-history-empty">Результатов пока нет — добавьте первый замер.</p>
            ) : (
              <ul className="tstudio-joints-history" aria-label={`История результатов: ${activeTest.name}`}>
                {activeHistory.map((r, i) => (
                  <li key={`${r.date}-${sideOf(r)}-${i}`} className="tstudio-joints-history-item">
                    <span className="tstudio-joints-history-date">{fmtDateFull(r.date)}</span>
                    <span className="tstudio-joints-history-side">{SIDE_LABEL[sideOf(r)]}</span>
                    <span className="tstudio-joints-history-val">{fmtValue(r.value, r.unit || activeTest.unit)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <h4 className="tstudio-joints-subtitle">Новый результат</h4>
            <div className="tstudio-joints-form">
              <Field label="Дата" htmlFor={dateId}>
                <input
                  id={dateId}
                  type="date"
                  className="tstudio-input tstudio-joints-date"
                  value={date}
                  onChange={(e) => {
                    setDate(e.target.value);
                    if (error) setError(null);
                  }}
                />
              </Field>
              <Field label="Значение">
                <Stepper
                  label="Значение"
                  value={value}
                  onChange={(v) => {
                    setValue(v);
                    if (error) setError(null);
                  }}
                  step={1}
                  unit={activeTest.unit || undefined}
                />
              </Field>
              <div className="tstudio-joints-group" role="group" aria-label="Сторона">
                <span className="tstudio-joints-group-label">Сторона</span>
                <div className="tstudio-joints-chips">
                  {SIDE_ORDER.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className="tstudio-joints-chip"
                      aria-pressed={side === s}
                      onClick={() => setSide(s)}
                    >
                      {SIDE_LABEL[s]}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {error ? (
            <p className="tstudio-joints-error" role="alert">
              {error}
            </p>
          ) : null}

          <div className="tstudio-joints-form-actions">
            <button
              type="button"
              className="tstudio-btn"
              data-kind="primary"
              disabled={!onSaveResult}
              onClick={handleSave}
            >
              Записать результат
            </button>
          </div>
        </div>
      ) : null}

      <p className="tstudio-joints-tests-note">Тесты — ориентир для отслеживания динамики, не диагноз.</p>
    </section>
  );
};

/* ── Действия отчёта ───────────────────────────────────────────────────── */

export interface JointReportActionsProps {
  onCopyText: () => void;
  onDownloadJson?: () => void;
  onDownloadText?: () => void;
  onPrint?: () => void;
  disabled?: boolean;
}

export const JointReportActions: React.FC<JointReportActionsProps> = ({
  onCopyText,
  onDownloadJson,
  onDownloadText,
  onPrint,
  disabled,
}) => (
  <div className="tstudio-joints-report">
    <div className="tstudio-joints-report-actions" role="group" aria-label="Действия отчёта">
      <button type="button" className="tstudio-btn" disabled={disabled} onClick={onCopyText}>
        Копировать отчёт
      </button>
      {onDownloadJson ? (
        <button type="button" className="tstudio-btn" disabled={disabled} onClick={onDownloadJson}>
          Скачать JSON
        </button>
      ) : null}
      {onDownloadText ? (
        <button type="button" className="tstudio-btn" disabled={disabled} onClick={onDownloadText}>
          Скачать текст
        </button>
      ) : null}
      {onPrint ? (
        <button type="button" className="tstudio-btn" disabled={disabled} onClick={onPrint}>
          Печать
        </button>
      ) : null}
    </div>
    <p className="tstudio-joints-report-note">Отчёт не диагноз — обсудите результаты с врачом или тренером.</p>
  </div>
);
