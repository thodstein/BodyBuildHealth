/**
 * WeeklyDigestCard.tsx — «Неделя в цифрах» на «Сегодня» (S2/L4).
 * Пн–Вс: тренировки/цель, тоннаж + дельта (только при базе), подходы, PR,
 * серия недель, топ-прирост e1RM. Шаринг текста и опциональное напоминание
 * в понедельник 09:00 (APK: локальное уведомление, web: честный отказ).
 */
import React, { useEffect, useMemo, useState } from 'react';
import type { WorkoutLog } from '../../../core/types';
import { localIsoDate } from '../../../core/local-date';
import {
  buildWeeklyDigest,
  formatWeeklyDigestText,
  nextWeeklyDigestAt,
  type WeeklyDigest,
} from '../../../engines/weekly-digest.engine';
import { copyOrShareText, shareOutcomeLabel, type ApkShareOutcome } from '../../../core/apk-share';
import { cancelLocalNotification, scheduleLocalNotificationAt } from '../../../core/native-bridge';
import { NOTIFY_PREFS_KEY, loadFeatureNotifyPrefs, shiftTimeOutOfQuietHours } from '../../../core/notifications';
import { formatTonnage, formatWeightDelta, getProfileUnits, type ProfileUnits } from '../../../core/profile-units';
import { ACCENT, diaryCard, diaryStyles } from './diary-tokens';
import { buildPeriodShareData, exportShareCardPng } from './workout-share-card';

const DIGEST_NOTIF_ID = 8905;
const DIGEST_PREF_KEY = 'he_weekly_digest_pref_v1';
const DIGEST_SCHEDULED_KEY = 'he_weekly_digest_scheduled_v1';

function readEnabled(): boolean {
  try {
    const raw = JSON.parse(localStorage.getItem(DIGEST_PREF_KEY) || 'null');
    return raw?.enabled === true;
  } catch {
    return false;
  }
}

/** Ближайший понедельник 09:00 с учётом тихих часов (Профиль → Настройки → Напоминания). */
function nextDigestScheduleMs(): number {
  const baseMs = nextWeeklyDigestAt(new Date(), 9).getTime();
  const quiet = loadFeatureNotifyPrefs();
  return shiftTimeOutOfQuietHours(baseMs, quiet, Date.now());
}

function hmOf(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const WEEKDAY_SHORT_RU = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'] as const;

/** Подпись фактического срабатывания: «пн 09:00», а после сдвига из тихих часов — «вт 08:00». */
function scheduleLabel(ms: number): string {
  const d = new Date(ms);
  const weekday = WEEKDAY_SHORT_RU[d.getDay()] ?? '';
  return weekday ? `${weekday} ${hmOf(ms)}` : hmOf(ms);
}

/** Текст для шаринга/уведомления: метрика — как в движке, империал — тоннаж в lb. */
function digestShareText(d: WeeklyDigest, units: ProfileUnits): string {
  if (units === 'metric' || !d || d.sessions <= 0) return formatWeeklyDigestText(d);
  const parts = [
    `${d.sessions} ${d.sessions === 1 ? 'тренировка' : d.sessions < 5 ? 'тренировки' : 'тренировок'}`,
    formatTonnage(d.volumeKg, units),
    `${d.sets} подх.`,
  ];
  if (d.durationMin != null) parts.push(`${d.durationMin} мин`);
  const delta =
    d.volumeDeltaPct == null
      ? ''
      : d.volumeDeltaPct > 0
        ? ` · тоннаж +${d.volumeDeltaPct}% к прошлой неделе`
        : d.volumeDeltaPct < 0
          ? ` · тоннаж ${d.volumeDeltaPct}% к прошлой неделе`
          : ' · тоннаж как на прошлой неделе';
  const pr = d.prs > 0 ? ` · 🏆 ${d.prs} PR` : '';
  return `Неделя ${d.label}: ${parts.join(' · ')}${delta}${pr}`;
}

export interface WeeklyDigestCardProps {
  historyWorkouts: WorkoutLog[];
  goalSessionsPerWeek?: number;
  onOpenResults?: () => void;
  /** Текущая дата ISO — для тестов. */
  todayIso?: string;
}

export const WeeklyDigestCard: React.FC<WeeklyDigestCardProps> = ({
  historyWorkouts,
  goalSessionsPerWeek = 0,
  onOpenResults,
  todayIso,
}) => {
  const today = todayIso || localIsoDate();
  const units = getProfileUnits();
  const digest = useMemo(
    () => buildWeeklyDigest(historyWorkouts, today, goalSessionsPerWeek),
    [historyWorkouts, today, goalSessionsPerWeek],
  );
  const [shareOutcome, setShareOutcome] = useState<ApkShareOutcome | null>(null);
  const [pngOutcome, setPngOutcome] = useState<ApkShareOutcome | null>(null);
  const [pngBusy, setPngBusy] = useState(false);
  const [notifyEnabled, setNotifyEnabled] = useState(false);
  const [notifyMsg, setNotifyMsg] = useState<string | null>(null);
  const [notifyBusy, setNotifyBusy] = useState(false);
  const [quietRev, setQuietRev] = useState(0);

  useEffect(() => {
    setNotifyEnabled(readEnabled());
  }, []);

  // Тихие часы живут в he_notify_prefs_v1 и меняются в Профиле без ремаунта карточки:
  // storage/focus пересчитывают расписание и подпись времени.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const bump = () => setQuietRev((n) => n + 1);
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === NOTIFY_PREFS_KEY) bump();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', bump);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', bump);
    };
  }, []);

  // Если напоминание включено — держим ближайший понедельник 09:00 запланированным.
  useEffect(() => {
    if (!notifyEnabled || typeof window === 'undefined') return;
    let cancelled = false;
    const nextMs = nextDigestScheduleMs();
    let stored = '';
    try {
      stored = localStorage.getItem(DIGEST_SCHEDULED_KEY) || '';
    } catch {
      stored = '';
    }
    if (stored === String(nextMs)) return;
    void scheduleLocalNotificationAt(DIGEST_NOTIF_ID, 'Неделя в цифрах', digestShareText(digest, units), nextMs).then(
      (ok) => {
        if (cancelled) return;
        if (ok) {
          try {
            localStorage.setItem(DIGEST_SCHEDULED_KEY, String(nextMs));
          } catch {
            /* ignore */
          }
        } else {
          // Нет APK/разрешения — не обещаем напоминание.
          setNotifyEnabled(false);
          setNotifyMsg('Напоминание доступно в APK при разрешённых уведомлениях');
          try {
            localStorage.removeItem(DIGEST_PREF_KEY);
          } catch {
            /* ignore */
          }
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [notifyEnabled, digest, units, quietRev]);

  const share = async () => {
    const outcome = await copyOrShareText(digestShareText(digest, units), 'Неделя в цифрах');
    setShareOutcome(outcome);
  };

  const sharePng = async () => {
    setPngBusy(true);
    try {
      const weekWorkouts = (Array.isArray(historyWorkouts) ? historyWorkouts : []).filter((w) => {
        const d = String(w?.date || '').slice(0, 10);
        return d >= digest.weekStart && d <= digest.weekEnd;
      });
      const data = buildPeriodShareData(weekWorkouts, digest.label, { title: 'Неделя в цифрах' });
      const outcome = await exportShareCardPng(data, `week_${digest.weekStart}.png`);
      setPngOutcome(outcome);
    } finally {
      setPngBusy(false);
    }
  };

  const toggleNotify = async () => {
    setNotifyBusy(true);
    setNotifyMsg(null);
    try {
      if (notifyEnabled) {
        await cancelLocalNotification(DIGEST_NOTIF_ID);
        setNotifyEnabled(false);
        try {
          localStorage.removeItem(DIGEST_PREF_KEY);
          localStorage.removeItem(DIGEST_SCHEDULED_KEY);
        } catch {
          /* ignore */
        }
        setNotifyMsg('Напоминание выключено');
      } else {
        const nextMs = nextDigestScheduleMs();
        const ok = await scheduleLocalNotificationAt(
          DIGEST_NOTIF_ID,
          'Неделя в цифрах',
          digestShareText(digest, units),
          nextMs,
        );
        if (ok) {
          setNotifyEnabled(true);
          try {
            localStorage.setItem(DIGEST_PREF_KEY, JSON.stringify({ enabled: true }));
            localStorage.setItem(DIGEST_SCHEDULED_KEY, String(nextMs));
          } catch {
            /* ignore */
          }
          setNotifyMsg(`Напомним ${scheduleLabel(nextMs)}`);
        } else {
          setNotifyMsg('Не удалось поставить — напоминания доступны в APK');
        }
      }
    } finally {
      setNotifyBusy(false);
    }
  };

  const goal = Math.max(0, Math.round(Number(goalSessionsPerWeek) || 0));
  const deltaText =
    digest.volumeDeltaPct == null
      ? digest.prevSessions === 0 && digest.sessions > 0
        ? 'нет базы для сравнения'
        : '—'
      : digest.volumeDeltaPct > 0
        ? `+${digest.volumeDeltaPct}% к прошлой`
        : digest.volumeDeltaPct < 0
          ? `${digest.volumeDeltaPct}% к прошлой`
          : 'как на прошлой';

  return (
    <div data-pl="weekly-digest" style={{ ...diaryCard, border: '1px solid rgba(34,211,238,0.18)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
        <div style={{ ...diaryStyles.label, marginBottom: 0, color: '#22d3ee' }}>
          📊 Неделя в цифрах · {digest.label}
        </div>
        {digest.streakWeeks > 0 && (
          <span
            style={{
              fontSize: 9,
              fontWeight: 800,
              padding: '2px 8px',
              borderRadius: 999,
              background: 'rgba(245,158,11,0.12)',
              border: '1px solid rgba(245,158,11,0.3)',
              color: '#f59e0b',
              whiteSpace: 'nowrap',
            }}
          >
            🔥 {digest.streakWeeks} нед. подряд
          </span>
        )}
      </div>

      <div style={{ display: 'flex', gap: 4, marginBottom: 8 }} aria-label="Дни недели">
        {digest.days.map((d) => {
          const isToday = d.date === today;
          return (
            <div
              key={d.date}
              style={{
                flex: '1 1 0',
                minWidth: 0,
                textAlign: 'center',
                padding: '4px 0',
                borderRadius: 8,
                background: d.trained ? 'rgba(0,230,138,0.12)' : 'rgba(255,255,255,0.035)',
                border: isToday
                  ? '1px solid var(--accent)'
                  : d.trained
                    ? '1px solid rgba(0,230,138,0.3)'
                    : '1px solid rgba(255,255,255,0.06)',
              }}
            >
              <div style={{ fontSize: 8, color: 'rgba(255,255,255,0.72)', fontWeight: 700 }}>{d.weekday}</div>
              <div
                style={{
                  margin: '3px auto 0',
                  width: 8,
                  height: 8,
                  borderRadius: 999,
                  background: d.trained ? ACCENT : 'rgba(255,255,255,0.12)',
                }}
              />
            </div>
          );
        })}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6, marginBottom: 8 }}>
        <div style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 9, padding: '7px 8px' }}>
          <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)' }}>Тренировки</div>
          <div style={{ fontSize: 15, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
            {goal > 0 ? `${digest.sessions}/${goal}` : digest.sessions}
          </div>
        </div>
        <div style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 9, padding: '7px 8px', minWidth: 0 }}>
          <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)' }}>Тоннаж</div>
          <div style={{ fontSize: 15, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
            {formatTonnage(digest.volumeKg, units)}
          </div>
          <div style={{ fontSize: 8.5, color: 'rgba(255,255,255,0.62)', marginTop: 1 }}>{deltaText}</div>
        </div>
        <div style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 9, padding: '7px 8px' }}>
          <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.72)' }}>Подходы</div>
          <div style={{ fontSize: 15, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{digest.sets}</div>
        </div>
      </div>

      {(digest.prs > 0 || digest.topExercise) && (
        <div style={{ fontSize: 10, marginBottom: 8, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {digest.prs > 0 && (
            <span
              style={{
                padding: '3px 8px',
                borderRadius: 999,
                background: 'rgba(245,158,11,0.12)',
                border: '1px solid rgba(245,158,11,0.3)',
                color: '#f59e0b',
                fontWeight: 700,
              }}
            >
              🏆 {digest.prs} PR
            </span>
          )}
          {digest.topExercise && (
            <span
              style={{
                padding: '3px 8px',
                borderRadius: 999,
                background: 'rgba(0,230,138,0.10)',
                border: '1px solid rgba(0,230,138,0.25)',
                color: ACCENT,
                fontWeight: 700,
              }}
            >
              {digest.topExercise.name}: {formatWeightDelta(digest.topExercise.deltaKg, units)} e1RM
            </span>
          )}
        </div>
      )}

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {onOpenResults && (
          <button
            type="button"
            onClick={onOpenResults}
            style={{
              flex: '1 1 110px',
              minHeight: 40,
              padding: '8px 10px',
              borderRadius: 10,
              border: '1px solid rgba(34,211,238,0.35)',
              background: 'rgba(34,211,238,0.10)',
              color: '#22d3ee',
              fontSize: 11,
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            Итоги →
          </button>
        )}
        <button
          type="button"
          onClick={share}
          style={{
            flex: '1 1 110px',
            minHeight: 40,
            padding: '8px 10px',
            borderRadius: 10,
            border: '1px solid rgba(255,255,255,0.12)',
            background: 'rgba(255,255,255,0.04)',
            color: '#fff',
            fontSize: 11,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          {shareOutcome ? shareOutcomeLabel(shareOutcome) : '📤 Поделиться'}
        </button>
        <button
          type="button"
          onClick={sharePng}
          disabled={pngBusy}
          style={{
            flex: '1 1 96px',
            minHeight: 40,
            padding: '8px 10px',
            borderRadius: 10,
            border: '1px solid rgba(255,255,255,0.12)',
            background: 'rgba(255,255,255,0.04)',
            color: '#fff',
            fontSize: 11,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          {pngBusy ? '…' : pngOutcome ? shareOutcomeLabel(pngOutcome) : '🖼 PNG'}
        </button>
        <button
          type="button"
          onClick={toggleNotify}
          disabled={notifyBusy}
          aria-pressed={notifyEnabled}
          style={{
            flex: '1 1 130px',
            minHeight: 40,
            padding: '8px 10px',
            borderRadius: 10,
            border: notifyEnabled ? '1px solid var(--accent)' : '1px solid rgba(255,255,255,0.12)',
            background: notifyEnabled ? 'rgba(0,230,138,0.12)' : 'rgba(255,255,255,0.04)',
            color: notifyEnabled ? ACCENT : '#fff',
            fontSize: 11,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          {notifyEnabled
            ? `🔔 Напомним ${scheduleLabel(nextDigestScheduleMs())}`
            : `🔔 Напомнить ${scheduleLabel(nextDigestScheduleMs())}`}
        </button>
      </div>
      {notifyMsg && (
        <div role="status" style={{ fontSize: 9.5, color: 'rgba(255,255,255,0.75)', marginTop: 6 }}>
          {notifyMsg}
        </div>
      )}
    </div>
  );
};

export default WeeklyDigestCard;
