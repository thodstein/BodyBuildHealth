/**
 * PrepWeeklyCheckinCard.tsx — недельные чек-ины Prep-цикла (остаток §14):
 *   выбор недели из prepWeekRefs(plan) → форма PrepWeekCheckin (дата/вес/сон/шаги/заметка)
 *   → savePrepWeekCheckin(planId, entry) (upsert по неделе, ключ he_prep_week_checkins_v1)
 *   → список последних чек-инов + сводка (последний вес/сон, avgWeight7d/avgSleep7d,
 *     prepStepsTrend, prepStrengthTrend по loadSessions()).
 *
 * Принципы:
 *   - свёрнута по умолчанию; на mount только ЧТЕНИЕ (чек-ины/дневники), запись — только по кнопке;
 *   - без <select>/checkbox: недели — чипы-кнопки с aria-pressed; тач-цели ≥44px;
 *   - ошибки валидации/хранилища → role="alert" без тихой лжи (savePrepWeekCheckin
 *     глотает Quota, поэтому persist проверяется чтением); успех → role="status".
 */
import React, { useMemo, useState } from 'react';
import { ACCENT, DIM, IN } from './training-ui';
import {
  avgSleep7d,
  avgWeight7d,
  loadPrepWeekCheckins,
  prepStepsTrend,
  prepStrengthTrend,
  prepWeekRefs,
  savePrepWeekCheckin,
  type PrepWeekCheckin,
  type PrepWeekRef,
} from '../../../engines/bb/bb-prep-weekly-log';
import { isoToday, type BBContestPrepPlan } from '../../../engines/bb/bb-contest-prep.engine';
import { loadSessions } from '../../../engines/workout-logger.engine';
import { getWeightLog } from '../../../engines/profile-store';

export interface PrepWeeklyCheckinCardProps {
  plan: BBContestPrepPlan;
  /** Ключ хранения чек-инов (program.meta.id — сохраняется после применения Prep-цикла). */
  planId: string;
}

const fieldStyle: React.CSSProperties = {
  ...IN,
  minHeight: 44,
  width: '100%',
  minWidth: 0,
  boxSizing: 'border-box',
  fontFamily: 'inherit',
};

const toggleStyle: React.CSSProperties = {
  width: '100%',
  minHeight: 44,
  minWidth: 0,
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  flexWrap: 'wrap',
  padding: '8px 10px',
  borderRadius: 10,
  background: 'transparent',
  border: '1px solid var(--border, rgba(255,255,255,0.1))',
  color: 'var(--text, #fff)',
  cursor: 'pointer',
  fontFamily: 'inherit',
  fontSize: 11,
  textAlign: 'left',
  boxSizing: 'border-box',
};

function chipStyle(active: boolean): React.CSSProperties {
  return {
    minHeight: 44,
    minWidth: 44,
    padding: '8px 10px',
    borderRadius: 12,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    fontFamily: 'inherit',
    fontSize: 10.5,
    fontWeight: active ? 800 : 600,
    lineHeight: 1.25,
    textAlign: 'left',
    cursor: 'pointer',
    color: active ? ACCENT : 'var(--text, #fff)',
    background: active ? 'var(--accent-soft, rgba(0,230,138,0.14))' : 'var(--surface-subtle, rgba(255,255,255,0.04))',
    border: active
      ? '1px solid var(--accent-line, rgba(0,230,138,0.45))'
      : '1px solid var(--border, rgba(255,255,255,0.12))',
    maxWidth: '100%',
    boxSizing: 'border-box',
    overflowWrap: 'anywhere',
  };
}

const saveBtnStyle: React.CSSProperties = {
  width: '100%',
  minHeight: 44,
  minWidth: 0,
  padding: '8px 12px',
  borderRadius: 12,
  border: '1px solid var(--accent-line, rgba(0,230,138,0.45))',
  background: 'var(--accent-soft, rgba(0,230,138,0.14))',
  color: ACCENT,
  fontFamily: 'inherit',
  fontSize: 11.5,
  fontWeight: 800,
  cursor: 'pointer',
  boxSizing: 'border-box',
  overflowWrap: 'anywhere',
};

const STATUS_STYLE: Record<'ok' | 'error', React.CSSProperties> = {
  ok: { color: '#4ade80', background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.28)' },
  error: { color: '#f87171', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)' },
};

function isValidIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function parseOptionalNumber(raw: string): { value?: number; error?: boolean } {
  const t = raw.trim().replace(',', '.');
  if (!t) return {};
  const n = Number(t);
  if (!Number.isFinite(n)) return { error: true };
  return { value: n };
}

function readWeightLogSafe(): Array<{ date: string; weight: number }> {
  try {
    return getWeightLog().map((e) => ({ date: e.date, weight: e.weight }));
  } catch {
    return [];
  }
}

function readSleepDiarySafe(): Array<{ date: string; hours: number }> {
  try {
    const raw = localStorage.getItem('he_sleep_diary');
    const arr = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((e: any) => e && typeof e.date === 'string')
      .map((e: any) => ({ date: String(e.date), hours: Number(e.hours) }))
      .filter((e) => Number.isFinite(e.hours));
  } catch {
    return [];
  }
}

function readWeekCheckinsSafe(planId: string): PrepWeekCheckin[] {
  try {
    return loadPrepWeekCheckins(planId);
  } catch {
    return [];
  }
}

function fmtNum(v: unknown): string {
  const n = Number(v);
  return v != null && Number.isFinite(n) ? String(n) : '—';
}

export const PrepWeeklyCheckinCard: React.FC<PrepWeeklyCheckinCardProps> = ({ plan, planId }) => {
  const [open, setOpen] = useState(false);
  const [checkins, setCheckins] = useState<PrepWeekCheckin[]>(() => readWeekCheckinsSafe(planId));
  const refs = useMemo<PrepWeekRef[]>(() => {
    try {
      return prepWeekRefs(plan);
    } catch {
      return [];
    }
  }, [plan]);
  const [selectedWeek, setSelectedWeek] = useState<number | null>(null);
  const activeWeek =
    selectedWeek != null && refs.some((r) => r.week === selectedWeek) ? selectedWeek : (refs[0]?.week ?? 1);

  const [date, setDate] = useState<string>(() => isoToday());
  const [weight, setWeight] = useState('');
  const [sleep, setSleep] = useState('');
  const [steps, setSteps] = useState('');
  const [note, setNote] = useState('');
  const [status, setStatus] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const summary = useMemo(() => {
    const asc = [...checkins].sort((a, b) => a.week - b.week);
    const rev = [...asc].reverse();
    const lastWeight = rev.find((c) => c.weightAvg != null && Number.isFinite(Number(c.weightAvg)))?.weightAvg;
    const lastSleep = rev.find((c) => c.sleepAvg != null && Number.isFinite(Number(c.sleepAvg)))?.sleepAvg;
    let weight7d: number | undefined;
    let sleep7d: number | undefined;
    try {
      weight7d = avgWeight7d(readWeightLogSafe(), isoToday());
    } catch {
      weight7d = undefined;
    }
    try {
      sleep7d = avgSleep7d(readSleepDiarySafe(), isoToday());
    } catch {
      sleep7d = undefined;
    }
    let stepsTrend: ReturnType<typeof prepStepsTrend> = null;
    try {
      stepsTrend = prepStepsTrend(checkins);
    } catch {
      stepsTrend = null;
    }
    return { lastWeight, lastSleep, weight7d, sleep7d, stepsTrend };
  }, [checkins]);

  const strengthDowns = useMemo(() => {
    if (!open) return [];
    try {
      return prepStrengthTrend(loadSessions() as any, plan);
    } catch {
      return [];
    }
  }, [open, plan, checkins]);

  const recent = useMemo(() => [...checkins].sort((a, b) => b.week - a.week).slice(0, 6), [checkins]);

  const selectWeek = (r: PrepWeekRef) => {
    setSelectedWeek(r.week);
    const existing = checkins.find((c) => c.week === r.week);
    setDate(existing?.date || isoToday());
    setWeight(existing?.weightAvg != null ? String(existing.weightAvg) : '');
    setSleep(existing?.sleepAvg != null ? String(existing.sleepAvg) : '');
    setSteps(existing?.stepsAvg != null ? String(existing.stepsAvg) : '');
    setNote(existing?.note ?? '');
    setStatus(null);
  };

  const handleSave = () => {
    const week = activeWeek;
    if (!Number.isInteger(week) || week < 1) {
      setStatus({ tone: 'error', text: 'Не выбрана неделя чек-ина — запись не выполнена.' });
      return;
    }
    if (!isValidIsoDate(date)) {
      setStatus({ tone: 'error', text: 'Дата чек-ина некорректна (нужен формат yyyy-mm-dd) — запись не выполнена.' });
      return;
    }
    const w = parseOptionalNumber(weight);
    if (w.error || (w.value != null && (w.value < 30 || w.value > 300))) {
      setStatus({ tone: 'error', text: 'Вес должен быть числом 30–300 кг или пустым — запись не выполнена.' });
      return;
    }
    const s = parseOptionalNumber(sleep);
    if (s.error || (s.value != null && (s.value <= 0 || s.value > 24))) {
      setStatus({ tone: 'error', text: 'Сон должен быть числом больше 0 и до 24 ч или пустым — запись не выполнена.' });
      return;
    }
    const st = parseOptionalNumber(steps);
    if (st.error || (st.value != null && (st.value < 0 || st.value > 100000))) {
      setStatus({ tone: 'error', text: 'Шаги должны быть числом 0–100000 или пустым — запись не выполнена.' });
      return;
    }
    const noteText = note.trim().slice(0, 500);

    let weightAvg = w.value;
    if (weightAvg == null) {
      try {
        weightAvg = avgWeight7d(readWeightLogSafe(), date);
      } catch {
        weightAvg = undefined;
      }
    }
    let sleepAvg = s.value;
    if (sleepAvg == null) {
      try {
        sleepAvg = avgSleep7d(readSleepDiarySafe(), date);
      } catch {
        sleepAvg = undefined;
      }
    }
    const stepsAvg = st.value != null ? Math.round(st.value) : undefined;

    if (weightAvg == null && sleepAvg == null && stepsAvg == null && !noteText) {
      setStatus({
        tone: 'error',
        text: 'Заполните хотя бы один показатель (вес, сон, шаги или заметку) — запись не выполнена.',
      });
      return;
    }
    if (!planId) {
      setStatus({ tone: 'error', text: 'Не удалось определить план для сохранения чек-ина недели.' });
      return;
    }
    const existing = checkins.find((c) => c.week === week);
    const existed = Boolean(existing);
    // Мержим с существующей записью недели: расширенные поля (waistCm/sessionsDone/psyche/cycle/advice)
    // сохраняются, а очищенные поля формы явно затираются undefined (JSON его опускает).
    const entry: PrepWeekCheckin = {
      ...(existing ?? {}),
      week,
      date,
      weightAvg,
      sleepAvg,
      stepsAvg,
      note: noteText || undefined,
    };
    try {
      savePrepWeekCheckin(planId, entry);
      // savePrepWeekCheckin пишет через writeStore с try/catch (quota молча) — проверяем persist.
      const persisted = readWeekCheckinsSafe(planId);
      const saved = persisted.find((c) => c.week === week);
      const ok =
        !!saved &&
        saved.date === entry.date &&
        (saved.weightAvg ?? null) === (entry.weightAvg ?? null) &&
        (saved.sleepAvg ?? null) === (entry.sleepAvg ?? null) &&
        (saved.stepsAvg ?? null) === (entry.stepsAvg ?? null) &&
        String(saved.note ?? '') === String(entry.note ?? '');
      if (!ok) {
        setStatus({
          tone: 'error',
          text: 'Не удалось сохранить чек-ин недели: хранилище недоступно (запись не подтверждена).',
        });
        return;
      }
      setCheckins(persisted);
      setWeight('');
      setSleep('');
      setSteps('');
      setNote('');
      setStatus({
        tone: 'ok',
        text: existed ? `Чек-ин недели ${week} обновлён (${date}).` : `Чек-ин недели ${week} сохранён (${date}).`,
      });
    } catch (e) {
      setStatus({
        tone: 'error',
        text: `Не удалось сохранить чек-ин недели: ${e instanceof Error && e.message ? e.message : 'ошибка хранилища'}`,
      });
    }
  };

  const stepsTrend = summary.stepsTrend;

  return (
    <section
      data-manual-bb-prep-week
      style={{
        padding: '8px 10px',
        borderRadius: 12,
        border: '1px solid var(--border, rgba(255,255,255,0.1))',
        background: 'rgba(255,255,255,0.03)',
        display: 'flex',
        flexDirection: 'column',
        gap: open ? 8 : 0,
        minWidth: 0,
        boxSizing: 'border-box',
        overflowWrap: 'anywhere',
      }}
    >
      <button
        type="button"
        data-manual-bb-prep-week-toggle
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        style={toggleStyle}
      >
        <span aria-hidden style={{ fontSize: 13 }}>
          📊
        </span>
        <span style={{ fontSize: 11.5, fontWeight: 800, color: ACCENT, minWidth: 0, overflowWrap: 'anywhere' }}>
          Недельные чек-ины
        </span>
        <span style={{ fontSize: 10, color: DIM, minWidth: 0, overflowWrap: 'anywhere' }}>
          {checkins.length}/{refs.length} нед
        </span>
        <span aria-hidden style={{ marginLeft: 'auto', fontSize: 11, color: DIM }}>
          {open ? '▾' : '▸'}
        </span>
      </button>

      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
          <div style={{ fontSize: 10.5, color: DIM, lineHeight: 1.4, overflowWrap: 'anywhere' }}>
            Чек-ины хранятся локально по программе (ключ недели — замена при повторе). Пустой вес/сон — подставим
            среднее за 7 дней из дневников веса/сна, если записи есть. Запись — только по кнопке.
          </div>

          {/* Сводка */}
          <div
            data-manual-bb-prep-week-summary
            style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 10.5, lineHeight: 1.45, minWidth: 0 }}
          >
            <div style={{ color: 'var(--text, #fff)', overflowWrap: 'anywhere' }}>
              {`⚖️ Последний вес: ${summary.lastWeight != null ? `${fmtNum(summary.lastWeight)} кг` : '—'} · 7д ср: ${
                summary.weight7d != null ? `${fmtNum(summary.weight7d)} кг` : '—'
              } · 😴 Последний сон: ${
                summary.lastSleep != null ? `${fmtNum(summary.lastSleep)} ч` : '—'
              } · 7д ср: ${summary.sleep7d != null ? `${fmtNum(summary.sleep7d)} ч` : '—'}`}
            </div>
            {stepsTrend && (
              <div style={{ color: stepsTrend.warning ? '#fbbf24' : 'var(--text, #fff)', overflowWrap: 'anywhere' }}>
                👟 Шаги: {stepsTrend.prev}→{stepsTrend.last}/дн ({stepsTrend.deltaPct}% за 2 нед)
                {stepsTrend.warning
                  ? ' ⚠ Снижение активности ≥20% за 2 нед: NEAT падает на дефиците — верните прогулки/шаги (7–10 тыс.), а не режьте калории первым шагом.'
                  : ''}
              </div>
            )}
            {strengthDowns.map((s) => (
              <div key={s.exercise} style={{ color: '#fbbf24', overflowWrap: 'anywhere' }}>
                📉 Сила падает: {s.exercise}: e1RM {s.before} → {s.after} кг ({s.deltaPct}%)
              </div>
            ))}
            {strengthDowns.length > 0 && (
              <div style={{ color: DIM, overflowWrap: 'anywhere' }}>
                Сила падает на дефиците — не заглубляйте дефицит и не добавляйте кардио; проверьте сон/белок.
              </div>
            )}
          </div>

          {/* Выбор недели: чипы-кнопки */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
            <div style={{ fontSize: 10.5, color: DIM }}>Неделя подготовки:</div>
            <div data-manual-bb-prep-week-refs style={{ display: 'flex', flexWrap: 'wrap', gap: 6, minWidth: 0 }}>
              {refs.map((r) => {
                const active = r.week === activeWeek;
                return (
                  <button
                    key={r.week}
                    type="button"
                    data-manual-bb-prep-week-chip={r.week}
                    aria-pressed={active}
                    aria-label={`Неделя ${r.week}: ${r.phaseLabel}, ${r.dateStart}–${r.dateEnd}`}
                    title={`${r.phaseLabel} · ${r.dateStart}–${r.dateEnd}`}
                    onClick={() => selectWeek(r)}
                    style={chipStyle(active)}
                  >
                    н{r.week} · {r.phaseLabel}
                  </button>
                );
              })}
              {refs.length === 0 && (
                <div style={{ fontSize: 10.5, color: DIM, overflowWrap: 'anywhere' }}>
                  В плане нет недель подготовки для чек-инов.
                </div>
              )}
            </div>
          </div>

          {/* Форма */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, minWidth: 0 }}>
            <div style={{ flex: '1 1 130px', minWidth: 0 }}>
              <label
                htmlFor="manual-prep-week-date"
                style={{ display: 'block', fontSize: 10.5, color: DIM, marginBottom: 4 }}
              >
                Дата записи
              </label>
              <input
                id="manual-prep-week-date"
                data-manual-bb-prep-week-date
                type="date"
                aria-label="Дата чек-ина недели"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                style={fieldStyle}
              />
            </div>
            <div style={{ flex: '1 1 110px', minWidth: 0 }}>
              <label
                htmlFor="manual-prep-week-weight"
                style={{ display: 'block', fontSize: 10.5, color: DIM, marginBottom: 4 }}
              >
                Вес ср., кг (30–300)
              </label>
              <input
                id="manual-prep-week-weight"
                data-manual-bb-prep-week-weight
                type="text"
                inputMode="decimal"
                aria-label="Средний вес за неделю, кг"
                placeholder="напр. 79.5"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                style={fieldStyle}
              />
            </div>
            <div style={{ flex: '1 1 110px', minWidth: 0 }}>
              <label
                htmlFor="manual-prep-week-sleep"
                style={{ display: 'block', fontSize: 10.5, color: DIM, marginBottom: 4 }}
              >
                Сон ср., ч (0–24)
              </label>
              <input
                id="manual-prep-week-sleep"
                data-manual-bb-prep-week-sleep
                type="text"
                inputMode="decimal"
                aria-label="Средний сон за неделю, часов"
                placeholder="напр. 7.5"
                value={sleep}
                onChange={(e) => setSleep(e.target.value)}
                style={fieldStyle}
              />
            </div>
            <div style={{ flex: '1 1 110px', minWidth: 0 }}>
              <label
                htmlFor="manual-prep-week-steps"
                style={{ display: 'block', fontSize: 10.5, color: DIM, marginBottom: 4 }}
              >
                Шаги/день
              </label>
              <input
                id="manual-prep-week-steps"
                data-manual-bb-prep-week-steps
                type="text"
                inputMode="numeric"
                aria-label="Средние шаги в день за неделю"
                placeholder="напр. 8500"
                value={steps}
                onChange={(e) => setSteps(e.target.value)}
                style={fieldStyle}
              />
            </div>
          </div>
          <div style={{ minWidth: 0 }}>
            <label
              htmlFor="manual-prep-week-note"
              style={{ display: 'block', fontSize: 10.5, color: DIM, marginBottom: 4 }}
            >
              Заметка (необязательно)
            </label>
            <input
              id="manual-prep-week-note"
              data-manual-bb-prep-week-note
              type="text"
              aria-label="Заметка к чек-ину недели"
              placeholder="самочувствие, сон, аппетит…"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              style={fieldStyle}
            />
          </div>

          <button type="button" data-manual-bb-prep-week-save onClick={handleSave} style={saveBtnStyle}>
            📊 Записать чек-ин недели
          </button>

          {status && (
            <div
              role={status.tone === 'error' ? 'alert' : 'status'}
              data-manual-bb-prep-week-status={status.tone}
              style={{
                ...STATUS_STYLE[status.tone],
                padding: '8px 10px',
                borderRadius: 10,
                fontSize: 10.5,
                overflowWrap: 'anywhere',
              }}
            >
              {status.text}
            </div>
          )}

          {recent.length > 0 ? (
            <div
              data-manual-bb-prep-week-list
              style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 10.5, minWidth: 0 }}
            >
              {recent.map((c) => (
                <div
                  key={c.week}
                  style={{
                    color: 'var(--text, #fff)',
                    lineHeight: 1.4,
                    overflowWrap: 'anywhere',
                    minWidth: 0,
                  }}
                >
                  🗓 Нед {c.week} · {c.date}
                  {c.weightAvg != null ? ` · вес ${c.weightAvg} кг` : ''}
                  {c.sleepAvg != null ? ` · сон ${c.sleepAvg} ч` : ''}
                  {c.stepsAvg != null ? ` · шаги ${c.stepsAvg}` : ''}
                  {c.note ? ` · ${c.note}` : ''}
                </div>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: 10.5, color: DIM, overflowWrap: 'anywhere' }}>
              Чек-инов недель пока нет — выберите неделю и запишите первый.
            </div>
          )}
        </div>
      )}
    </section>
  );
};
