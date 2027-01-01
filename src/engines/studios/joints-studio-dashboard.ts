/**
 * joints-studio-dashboard.ts — JT W11 (SX-01): модель верхнего экрана студии «Суставы».
 *
 * Собирает только реальные данные из localStorage (дневники, сессии движения, орто-тесты,
 * «мои ТТ», избранное/недавние, напоминания) + счётчики импорта. Без выдуманных чисел:
 * нет данных → null / 0 и честные подписи.
 */
import { localIsoDate } from '../../core/local-date';
import { loadJointSymptomLog, type JointSymptomEntry } from './joint-symptom-log.engine';
import {
  loadTriggerPointLog,
  triggerPointTrendFromEntries,
  type TriggerPointLogEntry,
  type TriggerPointTrend,
} from './trigger-point-log.engine';
import { loadMovementSessions, type MovementSession } from './movement-store';
import { loadOrthoResults, type OrthoTestResult } from './joint-ortho-tests';
import { loadMyTriggerPoints } from './trigger-point-my-points';
import { loadFavorites, loadRecent, type JointsFavorite } from './joints-favorites';
import { upcomingJointsReminders, type JointsReminderSetting } from './joints-reminders';
import { correlateMovementWithPain, type MovementCorrelationResult } from './movement-correlations';

export interface JointsDashboardCounts {
  areas: number;
  muscles: number;
  trps: number;
  exercises: number;
  guides: number;
  studies: number;
}

export const JOINTS_DASHBOARD_DEFAULT_COUNTS: JointsDashboardCounts = {
  areas: 16,
  muscles: 119,
  trps: 250,
  exercises: 258,
  guides: 225,
  studies: 547,
};

export interface JointsDashboardModel {
  generatedAt: string;
  today: string;
  painNow: {
    triggerLatest: TriggerPointLogEntry | null;
    jointLatest: JointSymptomEntry | null;
    trigger7d: number;
    joint7d: number;
  };
  triggerTrend: TriggerPointTrend;
  lastMovement: MovementSession | null;
  movementCount: number;
  counts: JointsDashboardCounts;
  weakLinks: Array<{ joint: string; pain: number; date: string }>;
  ortho: { total: number; positives: number; last: OrthoTestResult | null };
  myPoints: { total: number; tender: number };
  favorites: number;
  recent: JointsFavorite[];
  reminders: Array<{ setting: JointsReminderSetting; at: string }>;
  correlation: MovementCorrelationResult;
}

function daysAgoIso(today: string, n: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today);
  if (!m) return today;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) - n));
  return d.toISOString().slice(0, 10);
}

export function buildJointsDashboard(
  opts: {
    now?: string;
    nowIso?: string;
    counts?: Partial<JointsDashboardCounts>;
  } = {},
): JointsDashboardModel {
  const today = opts.now && /^\d{4}-\d{2}-\d{2}$/.test(opts.now) ? opts.now : localIsoDate();
  const weekStart = daysAgoIso(today, 6);

  const triggerLog = loadTriggerPointLog();
  const jointLog = loadJointSymptomLog();
  const sessions = loadMovementSessions();
  const ortho = loadOrthoResults();
  const myPoints = loadMyTriggerPoints();
  const favorites = loadFavorites();
  const recent = loadRecent().slice(0, 6);
  const reminders = upcomingJointsReminders(today, '00:00');

  const triggerLatest = triggerLog.length ? triggerLog[triggerLog.length - 1] : null;
  const jointLatest = jointLog.length ? jointLog[jointLog.length - 1] : null;

  const trigger7d = triggerLog.filter((e) => e.date >= weekStart && e.date <= today).length;
  const joint7d = jointLog.filter((e) => e.date >= weekStart && e.date <= today).length;

  const trend = triggerPointTrendFromEntries(triggerLog, 14, today);

  // Слабые звенья: последняя боль по каждому суставу ≥ 5/10 (из дневника симптомов суставов).
  const latestByJoint = new Map<string, JointSymptomEntry>();
  for (const e of jointLog) latestByJoint.set(e.joint, e);
  const weakLinks = [...latestByJoint.values()]
    .filter((e) => e.pain >= 5)
    .map((e) => ({ joint: e.joint, pain: e.pain, date: e.date }))
    .sort((a, b) => b.pain - a.pain || b.date.localeCompare(a.date));

  const counts: JointsDashboardCounts = {
    ...JOINTS_DASHBOARD_DEFAULT_COUNTS,
    ...(opts.counts || {}),
  };

  const orthoLast = ortho.length ? ortho[0] : null;
  const correlation = correlateMovementWithPain(sessions, triggerLog);

  return {
    generatedAt: opts.nowIso ?? new Date().toISOString(),
    today,
    painNow: { triggerLatest, jointLatest, trigger7d, joint7d },
    triggerTrend: trend,
    lastMovement: sessions.length ? sessions[0] : null,
    movementCount: sessions.length,
    counts,
    weakLinks,
    ortho: {
      total: ortho.length,
      positives: ortho.filter((r) => r.result === 'positive').length,
      last: orthoLast,
    },
    myPoints: { total: myPoints.length, tender: myPoints.filter((p) => p.tender).length },
    favorites: favorites.length,
    recent,
    reminders,
    correlation,
  };
}
