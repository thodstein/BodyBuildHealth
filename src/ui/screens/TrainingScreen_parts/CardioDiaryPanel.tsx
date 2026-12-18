/**
 * CardioDiaryPanel.tsx — дневник выполнения кардио: запись сессии,
 * статистика 7/28 дней, adherence недели активного цикла, рекомендация.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  loadCardioLog,
  saveCardioLogEntryChecked,
  removeCardioLogEntryChecked,
  CARDIO_LOG_KEY,
  CARDIO_LOG_ARCHIVE_KEY,
  CARDIO_LOG_EVENT,
  cardioLogStats,
  computeCardioAdvice,
  cardioWeekFact,
  estimateCardioEntryKcal,
  cardioIntervalAdherence,
  sanitizeCardioSport,
  CARDIO_SPORTS,
  CARDIO_SPORT_RU,
  type CardioSport,
  cardioPaceOrSpeed,
  validateCardioLogFields,
  clampCardioLogNumber,
  saveCardioWellness,
  loadCardioWellness,
  wellnessReadiness,
  type CardioLogEntry,
  type CardioLogFieldWarnings,
} from '../../../engines/lms/cardio-diary.engine';
import { cardioWeekAdherence } from '../../../engines/lms/cardio-diary.engine';
import {
  cardioWeightAdvice,
  cardioWeekForDate,
  cardioCoachHints,
  type CardioCycle,
  type CardioType,
  type CardioCoachHint,
} from '../../../engines/lms/cardio.engine';
import { getWeightLog } from '../../../engines/profile-store';
import {
  CARD,
  ROW,
  LABEL,
  HINT_SM,
  BTN,
  BTN_CTA,
  BTN_SMALL,
  INPUT,
  CHIP,
  CHIP_ACTIVE,
  Badge,
  TYPE_COLOR,
  EmptyState,
} from './CardioUI';
import { saveTextFileApk, saveCsvApk, copyOrShareText, shareOutcomeLabel } from '../../../core/apk-share';
import {
  loadCardioKcalContract,
  setCardioKcalInclude,
  publishCardioKcalContract,
  type CardioKcalContract,
} from '../../../engines/lms/cardio-nutrition-contract.engine';
import { ruCount, RU_SESSIONS } from '../../../engines/ru-plural';

const TYPES: CardioType[] = ['zone2', 'miss', 'hiit', 'recovery'];
const TYPE_LABEL: Record<CardioType, string> = { zone2: 'Zone 2', hiit: 'HIIT', miss: 'MISS', recovery: 'Recovery' };
const ADVICE_COLOR: Record<string, string> = { reduce: '#f87171', keep: '#22c55e', increase: '#3b82f6' };
const HINT_COLOR: Record<string, string> = { test: '#4ade80', deload: '#fbbf24', taper: '#eab308', peak: '#f87171' };
const HINT_ICON: Record<string, string> = { test: '🔬', deload: '🧘', taper: '📉', peak: '🎭' };

function newId(): string {
  return 'c-' + Date.now() + '-' + Math.floor(Math.random() * 1e6);
}

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

interface CardioPanelUndoSnapshot {
  liveRaw: string | null;
  archiveRaw: string | null;
}

function readCardioRaw(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function snapshotCardioPanelStorage(): CardioPanelUndoSnapshot {
  return {
    liveRaw: readCardioRaw(CARDIO_LOG_KEY),
    archiveRaw: readCardioRaw(CARDIO_LOG_ARCHIVE_KEY),
  };
}

/** Атомарно возвращает live+архив к raw-снимку с read-back и откатом при сбое. */
function restoreCardioPanelSnapshot(snapshot: CardioPanelUndoSnapshot): boolean {
  const pairs: [string, string | null][] = [
    [CARDIO_LOG_ARCHIVE_KEY, snapshot.archiveRaw],
    [CARDIO_LOG_KEY, snapshot.liveRaw],
  ];
  const baseline: [string, string | null][] = pairs.map(([key]) => [key, readCardioRaw(key)]);
  const rollback = () => {
    for (const [key, raw] of baseline) {
      try {
        if (raw === null) localStorage.removeItem(key);
        else localStorage.setItem(key, raw);
      } catch {
        /* rollback is best-effort */
      }
    }
  };
  for (const [key, raw] of pairs) {
    try {
      if (raw === null) {
        if (localStorage.getItem(key) !== null) localStorage.removeItem(key);
      } else if (localStorage.getItem(key) !== raw) {
        localStorage.setItem(key, raw);
      }
      if (localStorage.getItem(key) !== raw) throw new Error('read-back');
    } catch {
      rollback();
      return false;
    }
  }
  return true;
}

export const CardioDiaryPanel: React.FC<{
  cycle: CardioCycle | null;
  acwr?: number | null;
  recoveryLow?: boolean;
  onApplyWeightAdjust?: () => void;
  log?: CardioLogEntry[];
  onLogChanged?: () => void;
}> = ({ cycle, acwr, recoveryLow, onApplyWeightAdjust, log: logProp, onLogChanged }) => {
  const [internalLog, setInternalLog] = useState<CardioLogEntry[]>(() => loadCardioLog());
  // Управляемый режим: родитель (CardioDiaryStep) передаёт журнал и уведомляется
  // об изменениях — виджеты синхронизированы после сохранения в таймере.
  const log = logProp ?? internalLog;
  const commitLog = useCallback(
    (next: CardioLogEntry[]) => {
      if (onLogChanged) {
        onLogChanged();
      } else {
        setInternalLog(next);
      }
    },
    [onLogChanged],
  );
  const [date, setDate] = useState(todayIso());
  const [type, setType] = useState<CardioType>('zone2');
  // Sprint 5.2: дисциплина обязательна для честного TID (бег ≠ вело по пульсу).
  const [sport, setSport] = useState<CardioSport>('run');
  const [minutes, setMinutes] = useState('30');
  const [rpe, setRpe] = useState('');
  const [hr, setHr] = useState('');
  const [kcal, setKcal] = useState('');
  const [km, setKm] = useState('');
  // Ручная запись интервалов: без таймера атлет всё равно должен отметить
  // «сделал 6 из 8» — раньше это можно было только в заметке, а чип 🔁 и
  // приверженность по подходам видели только записи из таймера.
  const [intPlanned, setIntPlanned] = useState('');
  const [intDone, setIntDone] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<CardioLogFieldWarnings | null>(null);
  // Undo: raw-снимок live+архива до последней операции (добавление/обновление/удаление).
  const [undoPrev, setUndoPrev] = useState<CardioPanelUndoSnapshot | null>(null);
  // P1-аудит: односторонний вызов migrateCardioLogToIdb() удалён вместе с
  // IDB-зеркалом дневника (write-only зеркало без читателя; канон хранения —
  // localStorage + синк cloud-kv).
  const [wellness, setWellness] = useState(() => {
    const w = loadCardioWellness().find((x) => x.date === todayIso());
    return w ?? { sleep: 3, stress: 3, soreness: 3, mood: 3 };
  });

  const flashMsg = (m: string) => {
    setFlash(m);
    window.setTimeout(() => setFlash(null), 3000);
  };

  // Загрузить запись в форму для редактирования (та же id — save заменяет).
  const startEdit = (e: CardioLogEntry) => {
    setEditingId(e.id);
    setDate(e.date);
    setType(e.type);
    setMinutes(String(e.durationMin));
    setRpe(e.rpe != null ? String(e.rpe) : '');
    setHr(e.avgHr != null ? String(e.avgHr) : '');
    setKcal(e.calories != null ? String(e.calories) : '');
    setKm(e.distanceKm != null ? String(e.distanceKm) : '');
    setIntPlanned(e.intervalsPlanned != null ? String(e.intervalsPlanned) : '');
    setIntDone(e.intervalsDone != null ? String(e.intervalsDone) : '');
    setSport(sanitizeCardioSport(e.sport));
  };

  // Последний вес из журнала для оценки ккал (fallback — 80 кг).
  const lastWeight = useMemo<number | null>(() => {
    try {
      const weights = getWeightLog();
      const sorted = Array.isArray(weights)
        ? [...weights].filter((e) => Number.isFinite(e.weight)).sort((a, b) => (a.date < b.date ? 1 : -1))
        : [];
      return sorted.length > 0 ? sorted[0].weight : null;
    } catch {
      return null;
    }
  }, [log]);

  const stats7 = useMemo(() => cardioLogStats(log, 7), [log]);
  const stats28 = useMemo(() => cardioLogStats(log, 28), [log]);
  const intervals14 = useMemo(() => cardioIntervalAdherence(log, 14), [log]);
  const editingEntry = editingId ? (log.find((x) => x.id === editingId) ?? null) : null;
  const advice = useMemo(() => computeCardioAdvice(cycle, log, { acwr, recoveryLow }), [log, cycle, acwr, recoveryLow]);
  // Серия дней подряд. Было три разных расчёта в одном memo (два из них —
  // мёртвые: их результат перезатирался). Один проход: best по всем дням,
  // current — серия, оканчивающаяся не позже «сегодня».
  const streak = useMemo(() => {
    const dates = Array.from(new Set(log.filter((e) => e.completed).map((e) => e.date))).sort();
    if (dates.length === 0) return { current: 0, best: 0 };
    let best = 1,
      cur = 1;
    for (let i = 1; i < dates.length; i++) {
      const diff = Math.round((new Date(dates[i]).getTime() - new Date(dates[i - 1]).getTime()) / 86400000);
      if (diff === 1) cur++;
      else {
        best = Math.max(best, cur);
        cur = 1;
      }
    }
    best = Math.max(best, cur);
    // cur — серия, оканчивающаяся последней записью; если она старше
    // «сегодня» больше чем на день — серия прервана.
    const diffToday = Math.round(
      (new Date(todayIso()).getTime() - new Date(dates[dates.length - 1]).getTime()) / 86400000,
    );
    return { current: diffToday > 1 ? 0 : cur, best };
  }, [log]);
  const shareWeek = () => {
    const txt = `Кардио 7д: ${stats7.sessions} сесс · ${stats7.minutes} мин${stats7.km > 0 ? ` · ${stats7.km} км` : ''}${stats7.avgPace ? ` · ${stats7.avgPace}` : ''} · стрик ${streak.current}д (лучший ${streak.best}д)`;
    // АПК: нативный Share вместо «буфер или покажи текст на экране».
    void copyOrShareText(txt, 'Недельный отчёт кардио').then((res) => {
      if (res === 'failed') flashMsg(txt);
      else flashMsg(`${shareOutcomeLabel(res)} Недельный отчёт`);
    });
  };
  const adherence = useMemo(() => {
    if (!cycle) return null;
    // Текущая неделя по дате (неделя 1 = cycle.startDate); фоллбек — неделя 1.
    const weekForDate = cardioWeekForDate(cycle, todayIso(), cycle.startDate);
    const currentWeek = weekForDate ? weekForDate.week : 1;
    return cardioWeekAdherence(cycle, Math.min(currentWeek, cycle.totalWeeks), log, cycle.startDate);
  }, [log, cycle]);
  // Тренерская подсказка текущей недели (замер/делод/taper/пик).
  const weekHint = useMemo<CardioCoachHint | null>(() => {
    if (!cycle) return null;
    const weekForDate = cardioWeekForDate(cycle, todayIso(), cycle.startDate);
    const currentWeek = Math.min(weekForDate ? weekForDate.week : 1, cycle.totalWeeks);
    return cardioCoachHints(cycle).find((h) => h.week === currentWeek && h.kind !== 'work') ?? null;
  }, [cycle]);
  // Выполнение цикла в целом: прошедшие недели (сессии/минуты), до текущей.
  const cycleStats = useMemo(() => {
    if (!cycle) return null;
    const weekForDate = cardioWeekForDate(cycle, todayIso(), cycle.startDate);
    const currentWeek = Math.min(weekForDate ? weekForDate.week : 1, cycle.totalWeeks);
    const pastWeeks = cycle.weeks.filter((w) => w.week < currentWeek);
    if (pastWeeks.length === 0) return null;
    const planned = pastWeeks.reduce((s, w) => s + w.sessions.reduce((a, x) => a + x.weeklyFrequency, 0), 0);
    const plannedMin = pastWeeks.reduce((s, w) => s + w.totalMinutes, 0);
    const doneSessions = pastWeeks.reduce(
      (s, w) => s + cardioWeekAdherence(cycle, w.week, log, cycle.startDate).doneSessions,
      0,
    );
    const doneMin = pastWeeks.reduce((s, w) => s + cardioWeekFact(cycle, w.week, log, cycle.startDate).doneMinutes, 0);
    return {
      planned,
      plannedMin,
      doneSessions,
      doneMin,
      pctSessions: planned > 0 ? Math.round((doneSessions / planned) * 100) : null,
      pctMinutes: plannedMin > 0 ? Math.round((doneMin / plannedMin) * 100) : null,
      weeksDone: pastWeeks.length,
    };
  }, [cycle, log]);

  const add = () => {
    const w = validateCardioLogFields({ rpe, hr, km, minutes });
    if (w.rpe || w.hr || w.km || w.minutes) {
      setWarnings(w);
      flashMsg('⚠ Проверьте значения: ' + [w.rpe, w.hr, w.km, w.minutes].filter(Boolean).join('; '));
      return;
    }
    setWarnings(null);
    const dur = clampCardioLogNumber(minutes, 5, 180, 30);
    // Правка НЕ должна стирать то, чего нет в форме: факт по подходам
    // (`intervalsPlanned/Done`, workSec/restSec), заметку таймера, decoupling
    // из FIT и мощность. Раньше запись собиралась с нуля, и исправление RPE
    // молча превращало интервальную сессию в «обычную» — чип 🔁 исчезал,
    // а приверженность по подходам теряла данные.
    const prev = editingId ? (log.find((x) => x.id === editingId) ?? null) : null;
    // Подходы: план обязателен, «сделано» пустое = все по плану (так и написано
    // в placeholder). Больше плана записать нельзя — иначе чип «6 из 8» врал бы.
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
      completed: true,
      rpe: Number(rpe) > 0 ? Number(rpe) : undefined,
      avgHr: Number(hr) > 0 ? Number(hr) : undefined,
      calories:
        Number(kcal) > 0
          ? Number(kcal)
          : estimateCardioEntryKcal(type, dur, lastWeight ?? undefined, { sport: sanitizeCardioSport(sport) }),
      distanceKm: Number(km) > 0 ? Math.round(Number(km) * 10) / 10 : undefined,
      intervalsPlanned: plannedN,
      intervalsDone: doneN,
      // Sprint 5.2/5.3: дисциплина + provenance — иначе TID смешивает
      // бег и вело (разная калибровка пульса), а правка неотличима от импорта.
      sport: sanitizeCardioSport(sport),
      source: 'manual',
    };
    const snapshot = snapshotCardioPanelStorage();
    const next = saveCardioLogEntryChecked(entry);
    if (!next) {
      // Запись не легла в хранилище (quota): не показываем успех и не даём undo.
      flashMsg('⚠ Не удалось сохранить запись: недостаточно места на устройстве');
      return;
    }
    setUndoPrev(snapshot);
    commitLog(next);
    setKcal('');
    setKm('');
    setIntPlanned('');
    setIntDone('');
    setEditingId(null);
    flashMsg(editingId ? '✏️ Сессия обновлена' : '💾 Сессия записана');
  };

  const csvEscape = (v: unknown) => {
    const s = String(v ?? '');
    return `"${(/^[=+\-@]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`;
  };

  const exportCsv = () => {
    const head = 'Дата,Тип,Минуты,Км,Темп/скорость,Ккал,ЧСС,RPE,Интервалы,Завершено\n';
    const body = log
      .map((e) =>
        [
          e.date,
          TYPE_LABEL[e.type],
          e.durationMin,
          e.distanceKm ?? '',
          cardioPaceOrSpeed(e.sport, e.distanceKm, e.durationMin) ?? '',
          e.calories ?? '',
          e.avgHr ?? '',
          e.rpe ?? '',
          e.intervalsPlanned ? `${e.intervalsDone ?? 0}/${e.intervalsPlanned}` : '',
          e.completed ? 'да' : 'нет',
        ]
          .map(csvEscape)
          .join(','),
      )
      .join('\n');
    // АПК: <a download> файл не сохраняет — канон saveCsvApk (BOM внутри).
    void saveCsvApk(`cardio-log-${todayIso()}.csv`, head + body)
      .then((r) => flashMsg(r === 'saved' ? '📥 CSV экспортирован' : '⚠ CSV не сохранён'))
      .catch(() => flashMsg('⚠ CSV не сохранён'));
  };

  const exportJson = () => {
    const data = JSON.stringify(log, null, 2);
    void saveTextFileApk(`cardio-log-${todayIso()}.json`, data, 'application/json;charset=utf-8')
      .then((r) => flashMsg(r === 'saved' ? '📥 JSON экспортирован' : '⚠ JSON не сохранён'))
      .catch(() => flashMsg('⚠ JSON не сохранён'));
  };

  return (
    <div className="train-cardiodiary" style={CARD}>
      <div style={ROW}>
        <span style={{ ...LABEL, fontSize: 12.5 }}>📓 Дневник выполнения кардио</span>
        <Badge
          bg={streak.current >= 3 ? 'rgba(0,230,138,0.15)' : 'rgba(255,255,255,0.06)'}
          border={streak.current >= 3 ? 'rgba(0,230,138,0.32)' : 'rgba(255,255,255,0.08)'}
          color={streak.current >= 3 ? '#4ade80' : '#fff'}
        >
          🔥 стрик {streak.current}д · макс {streak.best}д
        </Badge>
        <button style={BTN_SMALL} onClick={exportCsv} title="Экспорт в CSV">
          📥 CSV
        </button>
        <button style={BTN_SMALL} onClick={exportJson} title="Экспорт в JSON">
          📥 JSON
        </button>
        {undoPrev && (
          <button
            style={{ ...BTN, minHeight: 44, padding: '8px 13px' }}
            onClick={() => {
              if (!restoreCardioPanelSnapshot(undoPrev)) {
                flashMsg('⚠ Не удалось отменить изменение: недостаточно места на устройстве');
                return;
              }
              setUndoPrev(null);
              commitLog(loadCardioLog());
              try {
                window.dispatchEvent(new CustomEvent(CARDIO_LOG_EVENT));
              } catch {
                /* ignore */
              }
              flashMsg('↩ Отменено');
            }}
            aria-label="Отменить последнее изменение"
          >
            ↩ Отменить
          </button>
        )}
      </div>
      {flash && (
        <div
          style={{
            fontSize: 11.5,
            fontWeight: 750,
            color: '#4ade80',
            background: 'rgba(0,230,138,0.08)',
            border: '1px solid rgba(0,230,138,0.28)',
            borderLeft: '3px solid #00e68a',
            borderRadius: 10,
            padding: '8px 11px',
            lineHeight: 1.5,
          }}
          role="status"
        >
          {flash}
        </div>
      )}

      <div style={ROW}>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={INPUT} aria-label="Дата" />
        {TYPES.map((t) => (
          <button key={t} style={type === t ? CHIP_ACTIVE : CHIP} onClick={() => setType(t)}>
            {TYPE_LABEL[t]}
          </button>
        ))}
      </div>
      <div style={{ ...ROW, gap: 6 }}>
        <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.82)', fontWeight: 700 }}>Дисциплина:</span>
        {CARDIO_SPORTS.map((s) => (
          <button
            key={s}
            data-cardio="diary-sport"
            style={sport === s ? CHIP_ACTIVE : CHIP}
            onClick={() => setSport(s)}
            aria-pressed={sport === s}
          >
            {CARDIO_SPORT_RU[s]}
          </button>
        ))}
      </div>
      {editingId && (
        <div style={{ fontSize: 11, color: '#fbbf24' }}>
          ✏️ Редактирование записи — сохраните или нажмите ✕ на строке, чтобы отменить.
          {editingEntry?.intervalsPlanned
            ? ` Подходы ${editingEntry.intervalsDone ?? 0}/${editingEntry.intervalsPlanned} и длительность работы/отдыха сохранятся.`
            : ''}
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(96px,1fr))', gap: 6 }}>
        <input
          value={minutes}
          onChange={(e) => setMinutes(e.target.value)}
          placeholder="Мин"
          inputMode="numeric"
          style={{ ...INPUT, width: 'auto' }}
          aria-label="Минуты"
        />
        <input
          value={rpe}
          onChange={(e) => setRpe(e.target.value)}
          placeholder="RPE 1-10"
          inputMode="numeric"
          style={{ ...INPUT, width: 'auto' }}
          aria-label="RPE"
        />
        <input
          value={hr}
          onChange={(e) => setHr(e.target.value)}
          placeholder="ЧСС"
          inputMode="numeric"
          style={{ ...INPUT, width: 'auto' }}
          aria-label="ЧСС"
        />
        <input
          value={kcal}
          onChange={(e) => setKcal(e.target.value)}
          placeholder="ккал (авто)"
          inputMode="numeric"
          style={{ ...INPUT, width: 'auto' }}
          aria-label="Ккал"
          title="Оставьте пустым — ккал рассчитаются по весу и типу сессии"
        />
        <input
          value={km}
          onChange={(e) => setKm(e.target.value)}
          placeholder="км"
          inputMode="decimal"
          style={{ ...INPUT, width: 'auto' }}
          aria-label="Км"
          title="Дистанция (для бега/езды)"
        />
        <input
          value={intPlanned}
          onChange={(e) => setIntPlanned(e.target.value)}
          placeholder="Подходов"
          inputMode="numeric"
          style={{ ...INPUT, width: 'auto' }}
          aria-label="Подходов план"
          title="Сколько отрезков было в плане (без таймера)"
        />
        <input
          value={intDone}
          onChange={(e) => setIntDone(e.target.value)}
          placeholder="Сделано (пусто = все)"
          inputMode="numeric"
          style={{ ...INPUT, width: 'auto' }}
          aria-label="Подходов сделано"
          title="Сколько отрезков выполнено; пусто = все по плану"
        />
        <button style={{ ...BTN_CTA, minHeight: 48 }} onClick={add}>
          {editingId ? '💾 Обновить' : '+ Записать'}
        </button>
        <button
          style={{ ...BTN, minHeight: 48 }}
          onClick={() => {
            setMinutes('30');
            setRpe('');
            setHr('');
            setKcal('');
            setKm('');
            setIntPlanned('');
            setIntDone('');
            setEditingId(null);
            setWarnings(null);
          }}
          aria-label="Сбросить форму"
        >
          ✕ Сбросить
        </button>
      </div>
      {warnings && (
        <div
          style={{
            fontSize: 11,
            color: '#f87171',
            background: 'rgba(239,68,68,0.08)',
            border: '1px solid rgba(239,68,68,0.3)',
            borderRadius: 8,
            padding: '6px 8px',
          }}
          role="alert"
        >
          ⚠ {[warnings.rpe, warnings.hr, warnings.km, warnings.minutes].filter(Boolean).join(' · ')}
        </div>
      )}

      {adherence && (
        <div
          style={{
            fontSize: 11.5,
            color: '#fff',
            background: 'rgba(0,230,138,0.06)',
            border: '1px solid rgba(0,230,138,0.22)',
            borderLeft: '3px solid #00e68a',
            borderRadius: 10,
            padding: '8px 11px',
            fontVariantNumeric: 'tabular-nums',
            lineHeight: 1.5,
          }}
        >
          Неделя {adherence.week}: выполнено {adherence.doneSessions}/{adherence.plannedSessions} сессий ·{' '}
          {adherence.doneMinutes}/{adherence.plannedMinutes} мин ({adherence.pctMinutes}%)
        </div>
      )}
      {weekHint && (
        <div
          style={{
            fontSize: 11.5,
            color: HINT_COLOR[weekHint.kind] ?? '#fff',
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid rgba(255,255,255,0.09)',
            borderLeft: `3px solid ${HINT_COLOR[weekHint.kind] ?? 'rgba(255,255,255,0.2)'}`,
            borderRadius: 10,
            padding: '8px 11px',
            lineHeight: 1.5,
          }}
        >
          {HINT_ICON[weekHint.kind] ?? '💡'} {weekHint.text}
        </div>
      )}
      {cycleStats && (
        <div
          style={{
            fontSize: 11.5,
            color: '#fff',
            background: 'rgba(59,130,246,0.07)',
            border: '1px solid rgba(59,130,246,0.24)',
            borderLeft: '3px solid #60a5fa',
            borderRadius: 10,
            padding: '8px 11px',
            fontVariantNumeric: 'tabular-nums',
            lineHeight: 1.5,
          }}
        >
          📊 Цикл: {cycleStats.weeksDone} пройденных нед · сессий {cycleStats.doneSessions}/{cycleStats.planned} (
          {cycleStats.pctSessions ?? 0}%) · минут {cycleStats.doneMin}/{cycleStats.plannedMin} (
          {cycleStats.pctMinutes ?? 0}%)
        </div>
      )}
      <div
        style={{
          fontSize: 11.5,
          color: '#fff',
          background: 'rgba(255,255,255,0.03)',
          border: '1px solid rgba(255,255,255,0.07)',
          borderRadius: 10,
          padding: '8px 11px',
          fontVariantNumeric: 'tabular-nums',
          lineHeight: 1.6,
        }}
      >
        7д: {ruCount(stats7.sessions, RU_SESSIONS)} · {stats7.minutes} мин{stats7.km > 0 ? ` · ${stats7.km} км` : ''}
        {stats7.avgPace ? ` · ${stats7.avgPace}` : ''}
        {stats7.kcal > 0 ? ` · ${stats7.kcal} ккал` : ''}
        {stats7.avgRpe != null ? ` · RPE ${stats7.avgRpe}` : ''}
        {stats7.avgHr != null ? ` · ЧСС ${stats7.avgHr}` : ''} · 28д: {ruCount(stats28.sessions, RU_SESSIONS)} ·{' '}
        {stats28.minutes} мин{stats28.km > 0 ? ` · ${stats28.km} км` : ''}
        {stats28.avgPace ? ` · ${stats28.avgPace}` : ''}
        {stats28.kcal > 0 ? ` · ${stats28.kcal} ккал` : ''}
      </div>
      {intervals14.sessions > 0 && (
        <div
          data-cardio="interval-adherence"
          style={{
            fontSize: 11.5,
            color: '#fff',
            background: 'rgba(245,158,11,0.07)',
            border: '1px solid rgba(245,158,11,0.22)',
            borderLeft: '3px solid #f59e0b',
            borderRadius: 10,
            padding: '8px 11px',
            fontVariantNumeric: 'tabular-nums',
            lineHeight: 1.5,
          }}
        >
          🔁 Интервалы 14д: {intervals14.done} из {intervals14.planned} подходов ({intervals14.pct}%)
          {intervals14.shortSessions > 0
            ? ` · недобрано в ${intervals14.shortSessions} из ${intervals14.sessions} сессий`
            : ' · все подходы сделаны'}
        </div>
      )}
      <div style={{ fontSize: 13, fontWeight: 850, color: ADVICE_COLOR[advice.action], letterSpacing: -0.1 }}>
        {advice.action === 'reduce' ? '▼ Снизить' : advice.action === 'increase' ? '▲ Увеличить' : '▶ Продолжать'}:{' '}
        {advice.reason}
      </div>
      {(() => {
        if (!cycle || (cycle.goal !== 'cut' && cycle.goal !== 'recomp' && cycle.goal !== 'bb_prep')) return null;
        try {
          const w = getWeightLog();
          if (!Array.isArray(w) || w.length === 0) return null;
          const wa = cardioWeightAdvice(w, cycle);
          if (wa.action !== 'increase') return null;
          return (
            <div
              style={{
                fontSize: 11,
                color: '#fbbf24',
                background: 'rgba(245,158,11,0.08)',
                border: '1px solid rgba(245,158,11,0.25)',
                borderRadius: 8,
                padding: '6px 8px',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
              role="status"
            >
              <div>⚖️ {wa.reason}</div>
              {onApplyWeightAdjust && (
                <button
                  style={{ ...BTN, minHeight: 44, padding: '5px 10px', alignSelf: 'flex-start' }}
                  onClick={onApplyWeightAdjust}
                  aria-label="Применить +15 мин Zone 2"
                >
                  ⚖️ Применить (+15 мин Zone 2)
                </button>
              )}
            </div>
          );
        } catch {
          return null;
        }
      })()}
      <KcalContractCard cycle={cycle} />
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          background: 'linear-gradient(180deg, rgba(255,255,255,0.04), rgba(255,255,255,0.015))',
          border: '1px solid rgba(255,255,255,0.08)',
          borderRadius: 13,
          padding: 12,
        }}
      >
        <div style={{ ...LABEL, fontSize: 11.5 }}>🧘 Wellness (POMS) — готовность {wellnessReadiness(wellness)}/10</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px,1fr))', gap: 7 }}>
          {[
            { k: 'sleep' as const, label: 'Сон 1-5' },
            { k: 'stress' as const, label: 'Стресс 1-5' },
            { k: 'soreness' as const, label: 'Боль 1-5' },
            { k: 'mood' as const, label: 'Настроение 1-5' },
          ].map((f) => (
            <div
              key={f.k}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 5,
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.06)',
                borderRadius: 10,
                padding: '8px 9px',
              }}
            >
              <span style={{ fontSize: 10.5, color: '#fff', fontWeight: 700 }}>{f.label}</span>
              <div style={ROW}>
                <button
                  style={{ ...BTN_SMALL, minWidth: 44 }}
                  onClick={() =>
                    setWellness((v) => ({
                      ...v,
                      [f.k]: Math.max(1, (v as unknown as Record<string, number>)[f.k] - 1),
                    }))
                  }
                  aria-label={`${f.label} уменьшить`}
                >
                  −
                </button>
                <span
                  style={{
                    minWidth: 24,
                    textAlign: 'center',
                    fontWeight: 850,
                    fontSize: 15,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {(wellness as unknown as Record<string, number>)[f.k]}
                </span>
                <button
                  style={{ ...BTN_SMALL, minWidth: 44 }}
                  onClick={() =>
                    setWellness((v) => ({
                      ...v,
                      [f.k]: Math.min(5, (v as unknown as Record<string, number>)[f.k] + 1),
                    }))
                  }
                  aria-label={`${f.label} увеличить`}
                >
                  +
                </button>
              </div>
            </div>
          ))}
        </div>
        <button
          style={{ ...BTN_SMALL, alignSelf: 'flex-start' }}
          onClick={() => {
            const entry = { date: todayIso(), ...wellness, readiness: wellnessReadiness(wellness) };
            saveCardioWellness(entry as unknown as Parameters<typeof saveCardioWellness>[0]);
            flashMsg(`🧘 Wellness сохранён — готовность ${entry.readiness}/10`);
          }}
        >
          💾 Сохранить wellness
        </button>
        {wellnessReadiness(wellness) < 4 && (
          <div
            style={{
              fontSize: 11,
              color: '#f87171',
              background: 'rgba(239,68,68,0.08)',
              border: '1px solid rgba(239,68,68,0.28)',
              borderRadius: 8,
              padding: '6px 8px',
            }}
            role="alert"
          >
            ⚠ Готовность {wellnessReadiness(wellness)}/10 — низкая: автотюн снизит объём/уберёт HIIT, восстановитесь
            (сон/стресс).
          </div>
        )}
        <div style={HINT_SM}>1=плохо, 5=отлично. Готовность влияет на автотюн (как в diary-autoreg).</div>
      </div>

      {log.length === 0 && (
        <EmptyState
          icon="📭"
          title="Записей пока нет"
          desc="Заполните форму выше и нажмите «+ Записать», чтобы вести журнал кардио."
        />
      )}
      {log.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          {(showAll ? log : log.slice(0, 6)).map((e) => (
            <div
              key={e.id}
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 7,
                background: 'linear-gradient(180deg, rgba(255,255,255,0.035), rgba(255,255,255,0.012))',
                border: '1px solid rgba(255,255,255,0.07)',
                borderLeft: `3px solid ${TYPE_COLOR[e.type] ?? 'rgba(255,255,255,0.16)'}`,
                borderRadius: 11,
                padding: '9px 11px',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <span style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.75)', minWidth: 82, fontWeight: 700 }}>
                {e.date}
              </span>
              <span
                style={{
                  fontSize: 11,
                  minWidth: 68,
                  fontWeight: 800,
                  color: TYPE_COLOR[e.type] ?? '#fff',
                  background: `${TYPE_COLOR[e.type] ?? '#fff'}14`,
                  border: `1px solid ${TYPE_COLOR[e.type] ?? '#fff'}28`,
                  borderRadius: 20,
                  padding: '3px 9px',
                  textAlign: 'center',
                }}
              >
                {TYPE_LABEL[e.type]}
              </span>
              {/* Sprint 5.2/5.3: дисциплина + provenance видны в строке. */}
              <span
                data-cardio="diary-sport-chip"
                style={{
                  fontSize: 10.5,
                  fontWeight: 700,
                  color: '#fff',
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.14)',
                  borderRadius: 20,
                  padding: '3px 9px',
                }}
              >
                {CARDIO_SPORT_RU[sanitizeCardioSport(e.sport)]}
              </span>
              {e.source === 'import' && (
                <span
                  title={`Импорт · ${e.updatedAt ?? 'дата правки не записана'}`}
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    color: '#93c5fd',
                    background: 'rgba(59,130,246,0.10)',
                    border: '1px solid rgba(59,130,246,0.28)',
                    borderRadius: 20,
                    padding: '3px 9px',
                  }}
                >
                  импорт
                </span>
              )}
              <span style={{ display: 'flex', flexWrap: 'wrap', gap: 5, flex: 1, alignItems: 'center' }}>
                {e.completed === false ? (
                  <span style={{ fontSize: 11.5, color: '#f87171', fontWeight: 800 }}>⏭ пропущена</span>
                ) : (
                  <span style={{ fontSize: 12, color: '#fff', fontWeight: 800 }}>{e.durationMin} мин</span>
                )}
                {e.completed !== false && e.rpe != null && (
                  <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.72)' }}>RPE {e.rpe}</span>
                )}
                {e.completed !== false && e.avgHr != null && (
                  <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.72)' }}>{e.avgHr} уд</span>
                )}
                {e.completed !== false && e.calories != null && e.calories > 0 && (
                  <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.72)' }}>{e.calories} ккал</span>
                )}
                {e.completed !== false && !!e.intervalsPlanned && (
                  <span
                    data-cardio="diary-intervals"
                    title={
                      e.workSec
                        ? `Работа ${Math.round(((e.workSec ?? 0) / 60) * 10) / 10} мин${e.restSec ? ` / отдых ${Math.round(((e.restSec ?? 0) / 60) * 10) / 10} мин` : ''}`
                        : `Подходов: ${e.intervalsDone ?? 0} из ${e.intervalsPlanned}`
                    }
                    style={{
                      fontSize: 10.5,
                      fontWeight: 800,
                      color: (e.intervalsDone ?? 0) >= e.intervalsPlanned ? '#4ade80' : '#fbbf24',
                      background: 'rgba(245,158,11,0.10)',
                      border: '1px solid rgba(245,158,11,0.28)',
                      borderRadius: 20,
                      padding: '3px 8px',
                    }}
                  >
                    🔁 {e.intervalsDone ?? 0}/{e.intervalsPlanned}
                  </span>
                )}
                {e.completed !== false && e.distanceKm != null && e.distanceKm > 0 && (
                  <>
                    <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.72)' }}>{e.distanceKm} км</span>
                    <span style={{ fontSize: 11, color: '#4ade80', fontWeight: 800 }}>
                      {cardioPaceOrSpeed(e.sport, e.distanceKm, e.durationMin)}
                    </span>
                  </>
                )}
              </span>
              <button
                style={{ ...BTN, minHeight: 44, minWidth: 44, padding: '8px 11px' }}
                onClick={() => startEdit(e)}
                aria-label={`Редактировать ${e.date}`}
                title="Редактировать"
              >
                ✎
              </button>
              <button
                style={{ ...BTN, minHeight: 44, minWidth: 44, padding: '8px 11px' }}
                onClick={() => {
                  const snapshot = snapshotCardioPanelStorage();
                  const next = removeCardioLogEntryChecked(e.id);
                  if (!next) {
                    // Удаление не записалось: строка и журнал остаются, undo не появляется.
                    flashMsg('⚠ Не удалось удалить запись: недостаточно места на устройстве');
                    return;
                  }
                  if (editingId === e.id) setEditingId(null);
                  setUndoPrev(snapshot);
                  commitLog(next);
                }}
                aria-label={`Удалить ${e.date}`}
              >
                ✕
              </button>
            </div>
          ))}
          {log.length > 6 && (
            <button
              style={{ ...BTN, minHeight: 44, padding: '5px 10px', alignSelf: 'flex-start' }}
              onClick={() => setShowAll((v) => !v)}
              aria-label={showAll ? 'Скрыть записи' : `Показать все записи (${log.length})`}
            >
              {showAll ? '▴ Скрыть' : `▾ Показать все (${log.length})`}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

/**
 * Карточка контракта «кардио → питание»: показывает, что реально видит
 * питание (ккал/нед, сегодняшний факт, уверенность) и позволяет выключить
 * учёт. Раньше ключ `he_cardio_kcal_note` писался и нигде не читался.
 */
const KcalContractCard: React.FC<{ cycle: CardioCycle | null }> = ({ cycle }) => {
  const [c, setC] = useState<CardioKcalContract | null>(() => loadCardioKcalContract());
  const [msg, setMsg] = useState<string | null>(null);
  const flash = (m: string) => {
    setMsg(m);
    window.setTimeout(() => setMsg(null), 3000);
  };
  if (!c) return null;
  const pct = Math.round(c.confidence * 100);
  return (
    <div
      data-cardio="kcal-contract"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 7,
        background: 'linear-gradient(180deg, rgba(96,165,250,0.08), rgba(96,165,250,0.02))',
        border: '1px solid rgba(96,165,250,0.26)',
        borderRadius: 13,
        padding: 12,
      }}
    >
      <div style={{ ...LABEL, fontSize: 11.5 }}>
        🍽 Питание видит кардио: {c.weeklyKcal} ккал/нед · уверенность {pct}%
      </div>
      <div style={HINT_SM}>
        Сегодня: {c.todayMinutes} мин · {c.todayKcal} ккал · основа: {c.basis === 'log' ? 'журнал' : 'план'} ·
        учитывается: {c.include ? 'да' : 'нет'}
      </div>
      <div style={ROW}>
        <button
          style={BTN_SMALL}
          onClick={() => {
            if (!cycle) {
              flash('⚠ Нет активного цикла');
              return;
            }
            const next = publishCardioKcalContract(cycle);
            setC(next);
            flash('✅ Пересчитано из журнала');
          }}
        >
          🔄 Пересчитать
        </button>
        <button
          style={BTN_SMALL}
          aria-pressed={c.include}
          onClick={() => {
            const next = setCardioKcalInclude(!c.include);
            setC(next);
            flash(next?.include ? '✅ Кардио учитывается в питании' : '⏸ Кардио НЕ учитывается в питании');
          }}
        >
          {c.include ? '⏸ Не учитывать в питании' : '▶ Учитывать в питании'}
        </button>
      </div>
      {msg && (
        <div style={{ fontSize: 10.5, color: '#4ade80' }} role="status" aria-live="polite">
          {msg}
        </div>
      )}
    </div>
  );
};
