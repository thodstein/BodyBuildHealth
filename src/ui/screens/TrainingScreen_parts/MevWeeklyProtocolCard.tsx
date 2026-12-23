/**
 * MevWeeklyProtocolCard.tsx — недельный протокол личного MEV (RP-сигналы) в ручном редакторе.
 *
 * Общая с ББ-авто и дневниковой карточкой калибровка (`he_bb_mev_calibration`):
 * старт с MEV−2 → +1 сет/нед, пока крепатура ≤2 и производительность не падает;
 * 2 подряд недели деградации (`mevSignalDegradation`) → авто-фиксация личного MEV.
 * «Завершить сейчас» фиксирует MEV вручную (без недель — стартовый MEV−2).
 *
 * Это ОТДЕЛЬНАЯ карточка от дневниковой `MevCalibrationCard` (волна 20): использует
 * собственные селекторы `data-manual-mev-weekly-*` и не занимает `data-manual-mev-*`,
 * чтобы не ломать существующие тесты/e2e (`.first()` на `[data-manual-mev-calibration]`).
 *
 * Stateless при mount/render: только чтение localStorage. Запись/сброс проверяются
 * обратным строгим чтением (`readManualMevCalibrationStrict`): ошибка записи
 * (quota/security) не маскируется под успех, а отказ чтения даёт «не удалось подтвердить»
 * вместо ложных «не применена» / «используется сохранённая калибровка». При ошибке
 * текущее состояние `cal` не скрывается и `onChanged` не вызывается.
 *
 * Синхронизация с соседними карточками/вкладками: `focus`, `visibilitychange`, `storage`
 * (любой ключ), `refreshKey` и кастомное событие `manual-mev-calibration-changed`
 * (диспатчится после собственных успешных записей/сброса). Внешние изменения не вызывают
 * `onChanged` — родитель уже обновлён их источником.
 *
 * Сброс (`🗑 Сбросить`) и запуск нового протокола поверх существующей калибровки
 * подтверждаются через `useConfirmDialog` (отмена/Escape ничего не меняют).
 *
 * Визуализация (волна 22): в раскрытой карточке — доступный график записанных недель
 * (`data-manual-mev-weekly-chart`, `data-manual-mev-weekly-week`) с тремя сигналами 0–5,
 * подсветкой деградации и сводкой «Недель / с деградацией / без деградации»; проекция
 * MEV по мышцам (`data-manual-mev-weekly-projection`) «Старт → MEV» — фактические значения
 * после фиксации или прогноз при завершении (клон `resolveMEVAfterCalibration` в useMemo,
 * НЕ сохраняется: рендер/эффекты не пишут в storage).
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CARD, BTN, BTN_GHOST, DIM, ACCENT } from './ManualUI';
import { useConfirmDialog } from './ConfirmDialog';
import { MUSCLE_LABEL_RU } from '../../../engines/volume-landmarks.engine';
import {
  allCalibrationMuscles,
  buildMEVCalibration,
  clearMEVCalibration,
  isMEVCalibrationComplete,
  mevCalibrationProgress,
  mevSignalDegradation,
  recordMEVCalibrationWeek,
  resolveMEVAfterCalibration,
  saveMEVCalibration,
  type MEVCalibration,
  type MEVCalibrationWeek,
  type MEVSignal,
} from '../../../engines/bb/bb-mev-calibration.engine';
import {
  loadManualMevCalibration,
  readManualMevCalibrationStrict,
} from '../../../engines/manual-constructor/manual-landmarks';

type MevStatusTone = 'ok' | 'info' | 'warning' | 'error';

interface MevStatus {
  tone: MevStatusTone;
  text: string;
}

type MevPeriodState = 'calibrated' | 'in-progress' | 'population';

const CHANGED_EVENT = 'manual-mev-calibration-changed';
const DEFAULT_DRAFT: MEVSignal = { pump: 4, soreness: 2, performance: 4 };
const SIGNAL_ROWS: ReadonlyArray<readonly [keyof MEVSignal, string]> = [
  ['pump', 'Накачка 0-5'],
  ['soreness', 'Крепатура 0-5'],
  ['performance', 'Производительность 0-5'],
];
const SIGNAL_CHART_ROWS: ReadonlyArray<readonly [keyof MEVSignal, string]> = [
  ['pump', 'Накачка'],
  ['soreness', 'Крепатура'],
  ['performance', 'Производительность'],
];

const SAVE_UNCONFIRMED_RU = '⚠ Не удалось подтвердить сохранение калибровки (хранилище недоступно) — проверьте позже.';
const SAVE_FAILED_RU =
  '⚠ Не удалось сохранить калибровку (локальное хранилище недоступно или переполнено) — калибровка не применена.';
const RESET_UNCONFIRMED_RU = '⚠ Не удалось подтвердить сброс калибровки (хранилище недоступно) — проверьте позже.';
const RESET_FAILED_RU =
  '⚠ Не удалось сбросить калибровку (локальное хранилище недоступно) — используется сохранённая калибровка.';

const STATUS_STYLE: Record<MevStatusTone, React.CSSProperties> = {
  ok: { color: '#4ade80', background: 'var(--accent-soft, rgba(0,230,138,0.14))', border: '1px solid var(--accent-line, rgba(0,230,138,0.45))' },
  info: { color: '#93c5fd', background: 'rgba(59,130,246,0.08)', border: '1px solid rgba(59,130,246,0.28)' },
  warning: { color: '#fbbf24', background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.28)' },
  error: { color: '#f87171', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)' },
};

const BTN_FULL: React.CSSProperties = {
  ...BTN,
  width: '100%',
  minHeight: 44,
  padding: '10px 12px',
  fontSize: 12,
  borderRadius: 'var(--ath-radius-sm, 10px)',
  boxSizing: 'border-box',
  maxWidth: '100%',
};

const BTN_GHOST_44: React.CSSProperties = {
  ...BTN_GHOST,
  minHeight: 44,
  padding: '10px 12px',
  fontSize: 12,
  borderRadius: 'var(--ath-radius-sm, 10px)',
  boxSizing: 'border-box',
  maxWidth: '100%',
};

function notifyCalibrationChanged(): void {
  try {
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(CHANGED_EVENT));
  } catch {
    /* noop */
  }
}

export interface MevWeeklyProtocolCardProps {
  /** Уровень программы (beginner/intermediate/advanced/enhanced) — вход старта протокола. */
  level: string;
  /** Внешний счётчик обновления: при изменении карточка перечитывает калибровку из storage. */
  refreshKey?: number;
  /** Вызывается только после собственных успешных записей/сброса (не при внешней синхронизации). */
  onChanged?: () => void;
}

export const MevWeeklyProtocolCard: React.FC<MevWeeklyProtocolCardProps> = ({ level, refreshKey, onChanged }) => {
  const { confirm } = useConfirmDialog();
  const [cal, setCal] = useState<MEVCalibration | null>(() => loadManualMevCalibration());
  const [draft, setDraft] = useState<MEVSignal>(DEFAULT_DRAFT);
  const [status, setStatus] = useState<MevStatus | null>(null);
  const [collapsed, setCollapsed] = useState(true);

  // Defensive-нормализация повреждённого he_bb_mev_calibration: weeks может отсутствовать,
  // быть не-массивом или содержать null/записи без signal. Чиним только локальный клон для
  // рендера/расчётов (в storage ничего не пишем).
  const weeks = useMemo<MEVCalibrationWeek[]>(() => {
    if (!cal || !Array.isArray(cal.weeks)) return [];
    return cal.weeks.filter(
      (w): w is MEVCalibrationWeek => !!w && typeof w === 'object' && !!w.signal && typeof w.signal === 'object',
    );
  }, [cal]);
  const safeCal = useMemo<MEVCalibration | null>(() => (cal ? { ...cal, weeks } : null), [cal, weeks]);
  const complete = isMEVCalibrationComplete(safeCal);
  const progress = mevCalibrationProgress(safeCal);
  const state: MevPeriodState = complete ? 'calibrated' : safeCal ? 'in-progress' : 'population';
  const stateBadge = complete ? '✅ калиброван' : safeCal ? `📈 нед ${progress.weeksDone}` : 'популяционные';
  const degradedWeeks = weeks.filter((w) => mevSignalDegradation(w.signal)).length;
  const cleanWeeks = weeks.length - degradedWeeks;
  // Прогноз для in-progress: чистый клон результата, НЕ сохраняется (никакого saveMEVCalibration
  // в рендере/эффекте). После фиксации показываем фактические userMevByMuscle.
  const forecast = useMemo(() => {
    if (!safeCal || complete) return null;
    try {
      return resolveMEVAfterCalibration(safeCal);
    } catch {
      return null;
    }
  }, [safeCal, complete]);

  const syncFromStorage = useCallback(() => {
    try {
      // Строгое чтение: если хранилище сейчас недоступно (getItem бросил), не скрываем
      // текущую калибровку в UI — ждём следующего сигнала синхронизации.
      const read = readManualMevCalibrationStrict();
      if (!read.ok) return;
      const next = read.value;
      setCal((prev) => {
        const prevJson = prev ? JSON.stringify(prev) : 'null';
        const nextJson = next ? JSON.stringify(next) : 'null';
        return prevJson === nextJson ? prev : next;
      });
    } catch {
      /* хранилище недоступно — оставляем текущее состояние */
    }
  }, []);

  // Перечитывание по внешнему refreshKey (например, после калибровки по дневнику).
  useEffect(() => {
    if (refreshKey === undefined) return;
    syncFromStorage();
  }, [refreshKey, syncFromStorage]);

  // Синхронизация с другими карточками/вкладками без onChanged: это внешние изменения.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onSync = () => syncFromStorage();
    try {
      window.addEventListener('focus', onSync);
      window.addEventListener('storage', onSync);
      window.addEventListener('manual-mev-calibration-changed', onSync);
      window.addEventListener('visibilitychange', onSync);
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onSync);
    } catch {
      return;
    }
    return () => {
      try {
        window.removeEventListener('focus', onSync);
        window.removeEventListener('storage', onSync);
        window.removeEventListener('manual-mev-calibration-changed', onSync);
        window.removeEventListener('visibilitychange', onSync);
        if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onSync);
      } catch {
        /* noop */
      }
    };
  }, [syncFromStorage]);

  /** Сохранить и подтвердить строгим обратным чтением (id + содержимое). */
  const persistAndVerify = (next: MEVCalibration): MEVCalibration | null => {
    saveMEVCalibration(next);
    const check = readManualMevCalibrationStrict();
    if (!check.ok) {
      setStatus({ tone: 'error', text: SAVE_UNCONFIRMED_RU });
      return null;
    }
    // Сравниваем и id, и содержимое: у record/finish id не меняется, поэтому одного id мало —
    // без сверки JSON отказ записи (quota/security) выглядел бы как успех со старой неделей.
    if (!check.value || check.value.id !== next.id || JSON.stringify(check.value) !== JSON.stringify(next)) {
      setStatus({ tone: 'error', text: SAVE_FAILED_RU });
      return null;
    }
    return check.value;
  };

  const handleStart = async () => {
    if (cal) {
      const ok = await confirm({
        title: 'Начать новый протокол MEV?',
        message: 'Текущая калибровка (включая результат по дневнику) будет заменена новым протоколом.',
        confirmLabel: 'Начать заново',
        danger: true,
      });
      if (!ok) return;
    }
    try {
      const lvl = level || 'intermediate';
      const next = buildMEVCalibration(lvl, allCalibrationMuscles(lvl));
      const stored = persistAndVerify(next);
      if (!stored) return;
      setCal(stored);
      setStatus({
        tone: 'ok',
        text: '🧪 Протокол запущен: старт MEV−2, +1 сет/нед; заполните сигналы недели после её завершения.',
      });
      onChanged?.();
      notifyCalibrationChanged();
    } catch {
      setStatus({ tone: 'error', text: SAVE_FAILED_RU });
    }
  };

  const handleRecord = () => {
    if (!safeCal || complete) return;
    try {
      const next = recordMEVCalibrationWeek(safeCal, draft);
      const stored = persistAndVerify(next);
      if (!stored) return;
      setCal(stored);
      const weeksDone = stored.weeks.length;
      const lastWeek = stored.weeks[stored.weeks.length - 1];
      if (isMEVCalibrationComplete(stored)) {
        setStatus({
          tone: 'ok',
          text: `✅ MEV зафиксирован: 2 недели деградации подряд — личный минимум зафиксирован (нед: ${weeksDone}).`,
        });
      } else {
        const degraded = lastWeek ? mevSignalDegradation(lastWeek.signal) : false;
        setStatus({
          tone: 'info',
          text: `📈 Неделя ${lastWeek?.weekNumber ?? weeksDone} записана (деградация: ${
            degraded ? 'да' : 'нет'
          }). Всего недель: ${weeksDone}.`,
        });
      }
      onChanged?.();
      notifyCalibrationChanged();
    } catch {
      setStatus({ tone: 'error', text: SAVE_FAILED_RU });
    }
  };

  const handleFinish = () => {
    if (!safeCal || complete) return;
    try {
      const weeksCount = safeCal.weeks.length;
      const resolved = resolveMEVAfterCalibration(safeCal);
      const stored = persistAndVerify(resolved);
      if (!stored) return;
      setCal(stored);
      setStatus({
        tone: 'ok',
        text:
          weeksCount === 0
            ? '✅ MEV зафиксирован вручную: без записанных недель личный MEV = стартовый (MEV−2).'
            : `✅ MEV зафиксирован вручную (недель: ${weeksCount}).`,
      });
      onChanged?.();
      notifyCalibrationChanged();
    } catch {
      setStatus({ tone: 'error', text: SAVE_FAILED_RU });
    }
  };

  const handleReset = async () => {
    if (!cal) return;
    const ok = await confirm({
      title: 'Сбросить личный MEV?',
      message: 'Калибровка будет удалена — вернутся популяционные MEV/MAV/MRV.',
      confirmLabel: 'Сбросить',
      danger: true,
    });
    if (!ok) return;
    try {
      clearMEVCalibration();
      const check = readManualMevCalibrationStrict();
      if (!check.ok) {
        setStatus({ tone: 'error', text: RESET_UNCONFIRMED_RU });
        return;
      }
      if (check.value) {
        setCal(check.value);
        setStatus({ tone: 'error', text: RESET_FAILED_RU });
        return;
      }
      setCal(null);
      setStatus({
        tone: 'info',
        text: 'Калибровка сброшена — используются популяционные MEV/MAV/MRV.',
      });
      onChanged?.();
      notifyCalibrationChanged();
    } catch {
      setStatus({ tone: 'error', text: RESET_FAILED_RU });
    }
  };

  return (
    <section
      data-manual-mev-weekly=""
      aria-label="Личный MEV — недельный протокол сигналов"
      style={{
        ...CARD,
        padding: 10,
        borderLeft: '3px solid #60a5fa',
        minWidth: 0,
        maxWidth: '100%',
        boxSizing: 'border-box',
      }}
    >
      <button
        type="button"
        data-manual-mev-weekly-toggle=""
        aria-expanded={!collapsed}
        aria-label={collapsed ? 'Показать недельный протокол личного MEV' : 'Скрыть недельный протокол личного MEV'}
        onClick={() => setCollapsed((v) => !v)}
        style={{
          width: '100%',
          minHeight: 44,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          flexWrap: 'wrap',
          padding: '8px 4px',
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          textAlign: 'left',
          fontFamily: 'inherit',
          color: 'inherit',
          minWidth: 0,
          boxSizing: 'border-box',
        }}
      >
        <span style={{ fontSize: 12, fontWeight: 800, color: '#60a5fa', minWidth: 0, overflowWrap: 'anywhere' }}>
          🎯 Личный MEV — недельный протокол
        </span>
        <span
          data-manual-mev-weekly-state={state}
          style={{
            marginLeft: 'auto',
            fontSize: 10,
            fontWeight: 700,
            padding: '2px 8px',
            borderRadius: 999,
            color: state === 'calibrated' ? ACCENT : state === 'in-progress' ? '#fbbf24' : '#93c5fd',
            background:
              state === 'calibrated'
                ? 'rgba(0,230,138,0.10)'
                : state === 'in-progress'
                  ? 'rgba(245,158,11,0.10)'
                  : 'rgba(59,130,246,0.10)',
            border: `1px solid ${
              state === 'calibrated'
                ? ACCENT
                : state === 'in-progress'
                  ? 'rgba(245,158,11,0.28)'
                  : 'rgba(59,130,246,0.28)'
            }`,
          }}
        >
          {stateBadge}
        </span>
        <span
          aria-hidden
          style={{
            fontSize: 11,
            color: 'var(--text, #fff)',
            transform: !collapsed ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: 'transform .2s',
            display: 'inline-block',
          }}
        >
          ▾
        </span>
      </button>

      {!collapsed && (
        <div style={{ marginTop: 6, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {complete && cal?.userMevByMuscle && (
            <>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, minWidth: 0 }}>
                {Object.entries(cal.userMevByMuscle).map(([m, v]) => (
                  <span
                    key={m}
                    data-manual-mev-weekly-badge={m}
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      padding: '2px 7px',
                      borderRadius: 999,
                      background: 'rgba(96,165,250,0.12)',
                      color: '#bfdbfe',
                      border: '1px solid rgba(96,165,250,0.25)',
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {MUSCLE_LABEL_RU[m] || m}: {v}
                  </span>
                ))}
              </div>
              <div style={{ fontSize: 10, color: DIM, lineHeight: 1.45, overflowWrap: 'anywhere' }}>
                Персональные MEV применяются к оценке объёма/качества ББ
              </div>
            </>
          )}

          {cal && !complete && (
            <div style={{ fontSize: 11, color: '#fbbf24', lineHeight: 1.45, overflowWrap: 'anywhere' }}>
              Калибровка в процессе (нед {progress.weeksDone}) — пока популяционные ориентиры.
            </div>
          )}

          {!cal && (
            <>
              <div style={{ fontSize: 11, color: 'var(--text, #fff)', lineHeight: 1.45, overflowWrap: 'anywhere' }}>
                Популяционные MEV/MAV/MRV (протокол не начат)
              </div>
              <div style={{ fontSize: 10, color: DIM, lineHeight: 1.45, overflowWrap: 'anywhere' }}>
                Протокол RP: старт с MEV−2, +1 сет/нед, пока крепатура ≤2 и производительность не падает; 2 подряд
                недели деградации → фиксация личного MEV.
              </div>
            </>
          )}

          {status && (
            <div
              role={status.tone === 'ok' || status.tone === 'info' ? 'status' : 'alert'}
              data-manual-mev-weekly-status={status.tone}
              style={{
                ...STATUS_STYLE[status.tone],
                fontSize: 10,
                lineHeight: 1.45,
                borderRadius: 8,
                padding: '6px 8px',
                overflowWrap: 'anywhere',
              }}
            >
              {status.text}
            </div>
          )}

          {/* Визуализация записанных недель: три сигнала 0–5, деградация, сводка. */}
          <div
            data-manual-mev-weekly-chart=""
            style={{
              minWidth: 0,
              maxWidth: '100%',
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div style={{ fontSize: 10, fontWeight: 700, color: '#93c5fd', overflowWrap: 'anywhere' }}>
              📊 Записанные недели протокола
            </div>
            <div
              data-manual-mev-weekly-summary=""
              style={{ fontSize: 10, color: 'var(--text, #fff)', lineHeight: 1.45, overflowWrap: 'anywhere' }}
            >
              {`Недель: ${weeks.length} · с деградацией: ${degradedWeeks} · без деградации: ${cleanWeeks}`}
            </div>
            <div style={{ fontSize: 9.5, color: DIM, lineHeight: 1.4, overflowWrap: 'anywhere' }}>
              2 недели деградации подряд → авто-фиксация личного MEV
            </div>
            {weeks.length === 0 ? (
              <div
                data-manual-mev-weekly-chart-empty=""
                style={{ fontSize: 10, color: DIM, lineHeight: 1.45, overflowWrap: 'anywhere' }}
              >
                Пока нет записанных недель
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                {weeks.map((week, idx) => {
                  const weekNo =
                    Number.isFinite(Number(week?.weekNumber)) && Number(week.weekNumber) > 0
                      ? Number(week.weekNumber)
                      : idx + 1;
                  const degraded = mevSignalDegradation(week?.signal);
                  return (
                    <div
                      key={`${weekNo}-${idx}`}
                      data-manual-mev-weekly-week={String(weekNo)}
                      data-manual-mev-weekly-week-degradation={degraded ? 'true' : 'false'}
                      aria-label={`Неделя ${weekNo}: накачка ${week?.signal?.pump}, крепатура ${
                        week?.signal?.soreness
                      }, производительность ${week?.signal?.performance}${degraded ? ', деградация' : ''}`}
                      style={{
                        border: degraded
                          ? '1px solid rgba(245,158,11,0.4)'
                          : '1px solid var(--border, rgba(255,255,255,0.1))',
                        background: degraded ? 'rgba(245,158,11,0.08)' : 'rgba(255,255,255,0.02)',
                        borderRadius: 8,
                        padding: '6px 8px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 3,
                        minWidth: 0,
                        boxSizing: 'border-box',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          flexWrap: 'wrap',
                          minWidth: 0,
                        }}
                      >
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            color: degraded ? '#fbbf24' : 'var(--text, #fff)',
                            overflowWrap: 'anywhere',
                          }}
                        >
                          Неделя {weekNo}
                        </span>
                        {degraded && (
                          <span style={{ fontSize: 9.5, fontWeight: 700, color: '#fbbf24', overflowWrap: 'anywhere' }}>
                            ⚠ деградация
                          </span>
                        )}
                      </div>
                      {SIGNAL_CHART_ROWS.map(([key, label]) => {
                        const raw = Number(week?.signal?.[key]);
                        const val = Number.isFinite(raw) ? Math.max(0, Math.min(5, Math.round(raw))) : 0;
                        const barColor =
                          degraded && (key === 'soreness' || key === 'performance') ? '#fbbf24' : '#60a5fa';
                        return (
                          <div
                            key={key}
                            data-manual-mev-weekly-chart-bar={key}
                            role="img"
                            aria-label={`Неделя ${weekNo}, ${label}: ${val} из 5`}
                            style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}
                          >
                            <span
                              style={{
                                fontSize: 9.5,
                                color: DIM,
                                flex: '0 0 auto',
                                maxWidth: '45%',
                                overflowWrap: 'anywhere',
                              }}
                            >
                              {label}
                            </span>
                            <span
                              style={{
                                flex: '1 1 60px',
                                minWidth: 0,
                                height: 8,
                                borderRadius: 999,
                                background: 'rgba(255,255,255,0.08)',
                                overflow: 'hidden',
                                display: 'block',
                              }}
                            >
                              <span
                                style={{
                                  display: 'block',
                                  height: '100%',
                                  width: `${val * 20}%`,
                                  background: barColor,
                                  borderRadius: 999,
                                }}
                              />
                            </span>
                            <span
                              data-manual-mev-weekly-chart-value={key}
                              style={{
                                fontSize: 10,
                                fontWeight: 800,
                                color: 'var(--text, #fff)',
                                minWidth: 14,
                                textAlign: 'right',
                              }}
                            >
                              {val}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Проекция MEV по мышцам «Старт → MEV»: факт после фиксации / прогноз в процессе. */}
          {cal && (
            <div
              data-manual-mev-weekly-projection=""
              style={{
                minWidth: 0,
                maxWidth: '100%',
                boxSizing: 'border-box',
                overflowX: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <div style={{ fontSize: 10, fontWeight: 700, color: '#93c5fd', overflowWrap: 'anywhere' }}>
                🎯 Проекция MEV «Старт → MEV» · {complete ? 'фактические значения' : 'прогноз при завершении'}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
                {Object.entries(cal.startSetsByMuscle || {}).map(([muscle, start]) => {
                  const actual = complete ? cal.userMevByMuscle?.[muscle] : undefined;
                  const predicted = !complete ? forecast?.userMevByMuscle?.[muscle] : undefined;
                  const mev = complete ? actual : predicted;
                  const mevText = mev != null && Number.isFinite(Number(mev)) ? String(mev) : '—';
                  return (
                    <div
                      key={muscle}
                      data-manual-mev-weekly-projection-row={muscle}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        flexWrap: 'wrap',
                        minWidth: 0,
                        padding: '3px 6px',
                        borderRadius: 6,
                        background: 'rgba(96,165,250,0.06)',
                        border: '1px solid rgba(96,165,250,0.16)',
                        boxSizing: 'border-box',
                        fontSize: 10,
                        lineHeight: 1.45,
                      }}
                    >
                      <span
                        style={{
                          fontWeight: 700,
                          color: 'var(--text, #fff)',
                          minWidth: 0,
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {MUSCLE_LABEL_RU[muscle] || muscle}
                      </span>
                      <span
                        style={{
                          color: 'var(--text, #fff)',
                          opacity: 0.85,
                          minWidth: 0,
                          overflowWrap: 'anywhere',
                        }}
                      >
                        Старт {start} → MEV {mevText}
                      </span>
                      <span
                        style={{
                          marginLeft: 'auto',
                          fontSize: 9,
                          fontWeight: 700,
                          color: complete ? ACCENT : '#fbbf24',
                          overflowWrap: 'anywhere',
                        }}
                      >
                        {complete ? 'факт' : 'прогноз'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {cal && !complete && (
            <div style={{ minWidth: 0 }}>
              <div
                style={{ fontSize: 10, fontWeight: 700, color: '#93c5fd', marginBottom: 4, overflowWrap: 'anywhere' }}
              >
                Сигнал этой недели (после недели №{weeks.length + 1}):
              </div>
              {SIGNAL_ROWS.map(([k, label]) => (
                <div
                  key={k}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    marginBottom: 4,
                    flexWrap: 'wrap',
                    minWidth: 0,
                  }}
                >
                  <span style={{ fontSize: 10, color: 'var(--text, #fff)', opacity: 0.85 }}>{label}</span>
                  <input
                    type="range"
                    min={0}
                    max={5}
                    step={1}
                    value={draft[k]}
                    data-manual-mev-weekly-slider={k}
                    aria-label={label}
                    onChange={(e) => setDraft((prev) => ({ ...prev, [k]: Number(e.target.value) }))}
                    style={{
                      flex: '1 1 110px',
                      minWidth: 0,
                      height: 44,
                      minHeight: 44,
                      accentColor: '#60a5fa',
                      cursor: 'pointer',
                    }}
                  />
                  <span
                    data-manual-mev-weekly-value={k}
                    style={{
                      fontSize: 10,
                      fontWeight: 800,
                      color: 'var(--text, #fff)',
                      minWidth: 16,
                      textAlign: 'right',
                    }}
                  >
                    {draft[k]}
                  </span>
                </div>
              ))}
              {mevSignalDegradation(draft) && (
                <div
                  role="alert"
                  data-manual-mev-weekly-degradation=""
                  style={{
                    fontSize: 10,
                    color: '#fbbf24',
                    lineHeight: 1.45,
                    marginBottom: 4,
                    overflowWrap: 'anywhere',
                  }}
                >
                  ⚠ Сигнал деградации — MEV зафиксируется на прошлой неделе (если это 2-я подряд).
                </div>
              )}
              <button
                type="button"
                data-manual-mev-weekly-record=""
                aria-label="Записать сигнал недели калибровки MEV"
                onClick={handleRecord}
                style={BTN_FULL}
              >
                📈 Записать неделю
              </button>
            </div>
          )}

          {!cal ? (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', minWidth: 0 }}>
              <button
                type="button"
                data-manual-mev-weekly-start=""
                aria-label="Запустить калибровку личного MEV"
                onClick={() => void handleStart()}
                style={{ ...BTN_FULL, flex: '1 1 170px' }}
              >
                🧪 Запустить калибровку
              </button>
              <button
                type="button"
                data-manual-mev-weekly-reset=""
                aria-label="Сбросить калибровку личного MEV"
                onClick={() => void handleReset()}
                disabled
                style={{ ...BTN_GHOST_44, flex: '0 1 auto', opacity: 0.45, cursor: 'not-allowed' }}
              >
                🗑 Сбросить
              </button>
            </div>
          ) : (
            <>
              {!complete && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', minWidth: 0 }}>
                  <button
                    type="button"
                    data-manual-mev-weekly-finish=""
                    aria-label="Завершить калибровку MEV сейчас"
                    onClick={handleFinish}
                    style={{ ...BTN_GHOST_44, flex: '1 1 140px' }}
                  >
                    ✅ Завершить сейчас
                  </button>
                  <button
                    type="button"
                    data-manual-mev-weekly-reset=""
                    aria-label="Сбросить калибровку личного MEV"
                    onClick={() => void handleReset()}
                    style={{ ...BTN_GHOST_44, flex: '1 1 110px' }}
                  >
                    🗑 Сбросить
                  </button>
                </div>
              )}
              <div style={{ fontSize: 10, color: DIM, lineHeight: 1.45, overflowWrap: 'anywhere' }}>
                Новый протокол заменит текущую калибровку (включая результат по дневнику)
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', minWidth: 0 }}>
                <button
                  type="button"
                  data-manual-mev-weekly-start=""
                  aria-label="Начать новый протокол калибровки MEV"
                  onClick={() => void handleStart()}
                  style={{ ...BTN_GHOST_44, flex: '1 1 160px' }}
                >
                  ↻ Начать новый протокол
                </button>
                {complete && (
                  <button
                    type="button"
                    data-manual-mev-weekly-reset=""
                    aria-label="Сбросить калибровку личного MEV"
                    onClick={() => void handleReset()}
                    style={{ ...BTN_GHOST_44, flex: '0 1 auto' }}
                  >
                    🗑 Сбросить
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
};

export default MevWeeklyProtocolCard;
