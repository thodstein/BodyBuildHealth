/**
 * strength-sport-closed-loop.engine.ts — advisory-свод замкнутого цикла ТА/стронга (волна 15).
 *
 * Чистый движок без DOM/storage/Date/random: вход не мутируется. Использует готовые
 * advisories sessionLogAnalytics (пороги/тексты не меняются) и существующий порог
 * scoreCheckin (strength-sport-planner-pro.engine.ts: suggestDeload = score <= 2).
 * Ничего не применяет автоматически: только сигналы для пользователя/тренера.
 *
 * Блокировка повышения (canScaleUp=false): только warn/stop-сигналы плохого make —
 * backoff_* (снижение/разгрузка → action 'replan'), top_band (техника/свежесть →
 * action 'technique') и низкий чек-ин (suggestDeload → action 'deload').
 * volume_drop — info без блокировки (может быть плановой разгрузкой).
 * blockers — id элементов, блокирующих повышение (kind 'warn' | 'stop').
 */

import type { StrengthSportPlan } from './strength-sport.types';
import type { SSessionSetLog } from './strength-sport-session-runner.engine';
import { sessionLogAnalytics } from './strength-sport-session-runner.engine';
import { scoreCheckin } from './strength-sport-planner-pro.engine';

export type ClosedLoopKindSS = 'info' | 'warn' | 'stop';

export interface ClosedLoopItemSS {
  id: string;
  kind: ClosedLoopKindSS;
  text: string;
  action?: 'replan' | 'checkin' | 'technique' | 'deload';
}

export interface ClosedLoopReportSS {
  items: ClosedLoopItemSS[];
  canScaleUp: boolean;
  blockers: string[];
  note: string;
}

const CLOSED_LOOP_NOTE = 'эвристики приложения (РКИ в ТА нет), не медрекомендация; решение за пользователем/тренером.';
const CLOSED_LOOP_EMPTY_NOTE =
  'журнала пока нет — сигналов нет; эвристики приложения (РКИ в ТА нет), не медрекомендация; решение за пользователем/тренером.';
const CHECKIN_ITEM_ID = 'checkin_deload';

function finiteNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

export interface ClosedLoopOptionsSS {
  checkinScore?: number | null;
  /** Опционально: фиксированный nowMs для детерминизма sessionLogAnalytics (7д-окно). */
  nowMs?: number;
}

/**
 * Свод советов замкнутого цикла по журналу и (опционально) чек-ину.
 * Нет логов и нет сигналов чек-ина → items [], canScaleUp=true, note о пустом журнале.
 * Детерминированный порядок: advisories sessionLogAnalytics в их порядке, затем чек-ин.
 */
export function buildClosedLoopAdvice(
  plan: StrengthSportPlan,
  logs: SSessionSetLog[],
  opts?: ClosedLoopOptionsSS,
): ClosedLoopReportSS {
  const list = Array.isArray(logs) ? logs : [];
  const nowMs = opts?.nowMs;
  const analytics = sessionLogAnalytics(plan, list, nowMs !== undefined ? { nowMs } : undefined);
  const items: ClosedLoopItemSS[] = [];

  for (const adv of analytics.advisories) {
    if (!adv || typeof adv !== 'object') continue;
    const id = String(adv.id ?? '');
    const text = String(adv.text ?? '');
    if (!id) continue;
    if (id.startsWith('backoff_')) {
      items.push({ id, kind: 'warn', text, action: 'replan' });
    } else if (id === 'top_band') {
      items.push({ id, kind: 'warn', text, action: 'technique' });
    } else {
      // volume_drop и любые будущие advisories — info без блокировки (консервативно).
      items.push({ id, kind: 'info', text });
    }
  }

  // Чек-ин: порог — существующий scoreCheckin (planner-pro: suggestDeload = score <= 2).
  // Скалярный checkinScore 1..5 прогоняем через scoreCheckin (все 5 полей = score),
  // чтобы не дублировать константу порога.
  const checkinScore = finiteNum(opts?.checkinScore);
  if (checkinScore !== null) {
    const scored = scoreCheckin({
      eventFatigue: checkinScore,
      grip: checkinScore,
      back: checkinScore,
      sleep: checkinScore,
      appetite: checkinScore,
    });
    if (scored.suggestDeload) {
      items.push({
        id: CHECKIN_ITEM_ID,
        kind: 'warn',
        text: `Последний недельный чек-ин: ${scored.score}/5 — scoreCheckin советует делод; рассмотрите разгрузку и обсудите с тренером.`,
        action: 'deload',
      });
    }
  }

  const blockers: string[] = [];
  for (const item of items) {
    if ((item.kind === 'warn' || item.kind === 'stop') && !blockers.includes(item.id)) blockers.push(item.id);
  }
  const canScaleUp = blockers.length === 0;
  const noLogs = analytics.totalSets === 0;
  const note =
    noLogs && items.length === 0
      ? CLOSED_LOOP_EMPTY_NOTE
      : noLogs
        ? `журнала пока нет — сигналов журнала нет; ${CLOSED_LOOP_NOTE}`
        : CLOSED_LOOP_NOTE;

  return { items, canScaleUp, blockers, note };
}
