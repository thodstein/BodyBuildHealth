/**
 * clock.ts — изолированные часы плеера тренировки.
 *
 * Раньше остаток отдыха (`timerSec`) и время сессии (`sessionTimerSec`) тикали
 * состоянием в SessionPlayer: каждый тик перерисовывал дерево на ~7 тыс. строк
 * и (для отдыха) писал localStorage. Теперь родитель хранит только стабильные
 * входы (конец отдыха/пауза, база+момент старта сессии), а листовые компоненты
 * сами тикают и рисуют цифры.
 */

import { useEffect, useState } from 'react';

/** Состояние отдыха между подходами. Меняется только на старт/паузу/завершение/+15с. */
export interface RestClock {
  running: boolean;
  /** Момент окончания отдыха (ms epoch); валиден при running. */
  endAt: number;
  /** Остаток на паузе, сек. */
  pausedRemaining: number;
  /** Полная длительность текущего отдыха, сек (для прогресс-бара). */
  total: number;
  /** Индекс упражнения, к которому относится отдых (-1 — нет). */
  exIdx: number;
  /** Секундомер (счёт вверх) вместо обратного отсчёта. */
  countUp?: boolean;
  /** Момент старта секундомера (ms epoch) для countUp. */
  startedAt?: number;
}

/** Остаток отдыха в секундах на момент `now` (округление вверх — как в старом тикере). */
export function restRemainingSec(clock: RestClock, now: number = Date.now()): number {
  if (!clock.running) return Math.max(0, Math.round(clock.pausedRemaining));
  if (clock.countUp) {
    const started = Number(clock.startedAt) > 0 ? Number(clock.startedAt) : clock.endAt;
    return Math.max(0, Math.floor((now - started) / 1000));
  }
  return Math.max(0, Math.ceil((clock.endAt - now) / 1000));
}

/**
 * Тикающий остаток отдыха для листовых компонентов.
 * Интервал живёт только пока отдых идёт; пауза не крутит таймер.
 */
export function useRestRemaining(clock: RestClock): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!clock.running) return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [clock.running, clock.endAt, clock.countUp, clock.startedAt]);
  return restRemainingSec(clock, now);
}

/** Часы сессии: накопленная база + момент возобновления (null — пауза). */
export interface SessionClock {
  baseSec: number;
  runningSince: number | null;
}

export function sessionElapsedSec(clock: SessionClock, now: number = Date.now()): number {
  const base = Number.isFinite(clock.baseSec) ? Math.max(0, clock.baseSec) : 0;
  if (clock.runningSince === null) return Math.floor(base);
  return Math.floor(base + Math.max(0, (now - clock.runningSince) / 1000));
}

/** Тикающее время сессии для листового счётчика. */
export function useSessionElapsed(clock: SessionClock): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (clock.runningSince === null) return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [clock.runningSince, clock.baseSec]);
  return sessionElapsedSec(clock, now);
}

/** Секунды → «MM:SS» (минуты не режутся до 99 — длинная тренировка честно показывает 105:00). */
export function formatClock(totalSec: number): string {
  const sec = Math.max(0, Math.floor(Number(totalSec) || 0));
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}
