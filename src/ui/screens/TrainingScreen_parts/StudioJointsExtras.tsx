/** StudioJointsExtras.tsx — дополнительные карточки студии суставов:
 * «Дневник симптомов», карточка протокола, батарея тестов и действия отчёта.
 *
 * Только представление: движки и данные приходят готовыми пропсами
 * (структурные типы ниже), расчётов и импортов студийных движков здесь нет.
 * Направление «Тренировочный журнал мастера»: примитивы StudioKit, классы
 * `.tstudio-joints-*`, токены темы, 44px-цели, без нативных select/checkbox.
 * Формулировки — наблюдения и ориентиры, не диагноз.
 */
import React, { useEffect, useId, useMemo, useState } from 'react';
import { ruCount, type RuPluralForms } from '../../../engines/ru-plural';
import { EmptyState, Field, InlineSheet, LedgerTable, Note, StatusTag, Stepper, type LedgerColumn } from './StudioKit';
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

function adherenceLine(adherence: ProtocolCardProps['adherence']): string {
  if (!adherence) return `Выполнение: ${DASH}`;
  const planned = Number.isFinite(adherence.planned) ? Math.max(0, Math.round(adherence.planned)) : 0;
  const done = Number.isFinite(adherence.done) ? Math.max(0, Math.round(adherence.done)) : 0;
  const pct = Number.isFinite(adherence.pct) ? adherence.pct : planned > 0 ? (done / planned) * 100 : 0;
  const last = adherence.lastDone ? fmtDateFull(adherence.lastDone) : DASH;
  return `Выполнение: ${done} из ${planned} (${fmtNum(pct, 1)}%) · последнее: ${last}`;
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

  return (
    <article className="tstudio-joints-protocol" aria-labelledby={titleId}>
      <header className="tstudio-joints-protocol-head">
        <h3 id={titleId} className="tstudio-joints-protocol-title">
          {protocol.title}
        </h3>
        <div className="tstudio-joints-protocol-tags">
          <StatusTag>Сустав: {jointLabel(protocol.joint)}</StatusTag>
          <StatusTag>Цель: {protocol.goal}</StatusTag>
          <StatusTag>Уровень: {protocol.level}</StatusTag>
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
      </div>

      <p className="tstudio-joints-protocol-note">Ориентир тренировочного плана, не диагноз.</p>
    </article>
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
