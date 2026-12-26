import { useEffect, useState, useCallback } from 'react';
import { BPEntry } from '../../../../../core/bp-hr-data';
import { isIsoDate, localIsoDate, mondayOfIso, parseLocalIsoDate, shiftIsoDate } from '../../../../../core/local-date';

export interface BPAlert {
  id: string;
  type: 'crisis' | 'high' | 'trend_up' | 'missed_measurement' | 'medication_reminder';
  severity: 'critical' | 'warning' | 'info';
  title: string;
  message: string;
  timestamp: string;
  dismissed: boolean;
}

interface UseBPAlertsOptions {
  entries: BPEntry[];
  medicationTaken?: boolean;
  lastMeasurementDate?: string;
  /** Явный opt-out напоминаний о лекарствах (по умолчанию включены при повышенном сегодняшнем АД). */
  medicationReminderEnabled?: boolean;
}

const DISMISSED_KEY = 'he_bp_alerts_dismissed';
const MED_COOLDOWN_PREFIX = 'med-cooldown-';
const MED_COOLDOWN_DAYS = 7;

function isMedCooldownActive(ids: Set<string>, today: string): boolean {
  for (const id of ids) {
    if (!id.startsWith(MED_COOLDOWN_PREFIX)) continue;
    const until = id.slice(MED_COOLDOWN_PREFIX.length);
    if (isIsoDate(until) && today <= until) return true;
  }
  return false;
}

function addMedCooldown(ids: Set<string>, today: string): void {
  for (const id of [...ids]) if (id.startsWith(MED_COOLDOWN_PREFIX)) ids.delete(id);
  ids.add(`${MED_COOLDOWN_PREFIX}${shiftIsoDate(today, MED_COOLDOWN_DAYS)}`);
}

function loadDismissed(): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(DISMISSED_KEY) || '[]');
    return Array.isArray(raw) ? new Set(raw) : new Set();
  } catch {
    return new Set();
  }
}

function saveDismissed(ids: Set<string>): void {
  try {
    localStorage.setItem(DISMISSED_KEY, JSON.stringify([...ids]));
  } catch {}
}

export function useBPAlerts({
  entries,
  medicationTaken,
  lastMeasurementDate,
  medicationReminderEnabled = true,
}: UseBPAlertsOptions): [BPAlert[], (id: string) => void, () => void, () => void] {
  const [alerts, setAlerts] = useState<BPAlert[]>([]);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(loadDismissed);

  useEffect(() => {
    const newAlerts: BPAlert[] = [];
    // Проход 173: «сегодня» — календарный день пользователя. UTC-дата местным
    // утром (по UTC ещё вчера) не находила сегодняшнего замера, и напоминание
    // «измерьте давление» приходило повторно.
    const today = localIsoDate();

    // 1. Crisis alert (latest reading)
    if (entries.length > 0) {
      const latest = entries[0];
      if (latest.systolic >= 180 || latest.diastolic >= 120) {
        newAlerts.push({
          id: `crisis-${latest.date}`,
          type: 'crisis',
          severity: 'critical',
          title: '🚨 КРИЗИС АД',
          message: `Последнее измерение ${latest.systolic}/${latest.diastolic} — немедленно обратитесь к врачу!`,
          timestamp: latest.date,
          dismissed: dismissedIds.has(`crisis-${latest.date}`),
        });
      } else if (latest.systolic >= 160 || latest.diastolic >= 100) {
        newAlerts.push({
          id: `high-${latest.date}`,
          type: 'high',
          severity: 'warning',
          title: '⚠️ Высокое АД',
          message: `Последнее измерение ${latest.systolic}/${latest.diastolic} выше целевого уровня`,
          timestamp: latest.date,
          dismissed: dismissedIds.has(`high-${latest.date}`),
        });
      }
    }

    // 2. Trend alert (3 consecutive increases).
    // entries приходят newest-first (как их отдаёт BPDiary/sortEntriesByTimestamp):
    // [0] — свежее, [2] — самое старое из последних трёх. Рост — это когда
    // каждое следующее по времени измерение выше предыдущего.
    if (entries.length >= 3) {
      const recent3 = entries.slice(0, 3);
      const newest = recent3[0];
      const middle = recent3[1];
      const oldest = recent3[2];
      const trendUp = middle.systolic > oldest.systolic && newest.systolic > middle.systolic;
      const rise = newest.systolic - oldest.systolic;
      if (trendUp && rise > 10) {
        const id = `trend-${today}`;
        newAlerts.push({
          id,
          type: 'trend_up',
          severity: 'warning',
          title: '📈 Тренд вверх',
          message: `АД растёт 3 измерения подряд (+${rise} мм рт.ст.)`,
          timestamp: today,
          dismissed: dismissedIds.has(id),
        });
      }
    }

    // 3. Missed measurement (no measurement today).
    // На пустом дневнике (замеров ещё не было) алерт «пропущено» — ложный:
    // показываем его только когда предыдущие измерения уже есть.
    // Даты — календарные локальные (parseLocalIsoDate, не UTC-парсинг new Date).
    const latestDate = lastMeasurementDate || entries[0]?.date;
    if (entries.length > 0 && latestDate && latestDate !== today) {
      const lastDate = parseLocalIsoDate(latestDate);
      const todayDate = parseLocalIsoDate(today);
      if (lastDate && todayDate) {
        const diffDays = Math.round((todayDate.getTime() - lastDate.getTime()) / (1000 * 60 * 60 * 24));
        if (diffDays >= 1) {
          // Один id на календарную неделю: скрыл — не напоминает каждый день
          // заново, а новая неделя честно возвращает напоминание.
          const id = `missed-${mondayOfIso(today) ?? today}`;
          newAlerts.push({
            id,
            type: 'missed_measurement',
            severity: 'info',
            title: '📅 Пропущено измерение',
            message: `Сегодня ещё не было измерения АД. Последнее: ${latestDate}`,
            timestamp: today,
            dismissed: dismissedIds.has(id),
          });
        }
      }
    }

    // 4. Medication reminder (if medication was expected but not taken)
    // Только по СЕГОДНЯШНЕМУ повышенному систолическому АД (≥140) и явной
    // отметке «лекарство не принято»: старые записи, нормальное АД и
    // незаполненное поле не должны слать напоминания; после скрытия — пауза N дней.
    if (entries.length > 0 && medicationReminderEnabled) {
      const latest = entries[0];
      const notTaken = latest.medicationTaken === false || medicationTaken === false;
      if (latest.date === today && notTaken && latest.systolic >= 140) {
        const id = `med-${latest.date}`;
        newAlerts.push({
          id,
          type: 'medication_reminder',
          severity: 'info',
          title: '💊 Напоминание о лекарствах',
          message: `АД повышено (${latest.systolic}/${latest.diastolic}), рекомендован приём назначенных препаратов`,
          timestamp: latest.date,
          dismissed: dismissedIds.has(id) || isMedCooldownActive(dismissedIds, today),
        });
      }
    }

    setAlerts(newAlerts);
  }, [entries, medicationTaken, lastMeasurementDate, dismissedIds, medicationReminderEnabled]);

  const dismissAlert = useCallback((id: string) => {
    setAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, dismissed: true } : a)));
    setDismissedIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      if (id.startsWith('med-') && !id.startsWith(MED_COOLDOWN_PREFIX)) addMedCooldown(next, localIsoDate());
      saveDismissed(next);
      return next;
    });
  }, []);

  /** Скрыть все текущие алерты разом (недельные id не вернутся до новой недели). */
  const dismissAll = useCallback(() => {
    const visible = alerts.filter((a) => !a.dismissed).map((a) => a.id);
    if (visible.length === 0) return;
    setAlerts((prev) => prev.map((a) => (a.dismissed ? a : { ...a, dismissed: true })));
    setDismissedIds((prev) => {
      const next = new Set(prev);
      for (const id of visible) next.add(id);
      if (visible.some((id) => id.startsWith('med-') && !id.startsWith(MED_COOLDOWN_PREFIX))) {
        addMedCooldown(next, localIsoDate());
      }
      saveDismissed(next);
      return next;
    });
  }, [alerts]);

  /** Сброс скрытых алертов (очистка дневника): чистит и localStorage-ключ. */
  const resetAlerts = useCallback(() => {
    try {
      localStorage.removeItem(DISMISSED_KEY);
    } catch {
      /* ignore */
    }
    setDismissedIds(new Set());
    setAlerts([]);
  }, []);

  return [alerts, dismissAlert, resetAlerts, dismissAll] as const;
}
