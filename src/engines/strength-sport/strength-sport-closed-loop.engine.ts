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
 * Волна 16 (P2-3): safety из сохранённой отметки боли/красных флагов:
 *  - stop (красная боль / hard red flags) → kind 'stop', блокирует повышение;
 *  - caution (жёлтая боль) → kind 'warn', тоже блокирует повышение консервативно
 *    (правило Silbernagel: при жёлтой боли вес/объём не повышаем);
 *  - ok/null — без изменений. caution блокирует scale-up так же, как warn.
 * blockers — id элементов, блокирующих повышение (kind 'warn' | 'stop');
 * blockerLabels — их короткие русские подписи (label, fallback text) для UI.
 */

import type { StrengthSportPlan } from './strength-sport.types';
import type { SSessionSetLog } from './strength-sport-session-runner.engine';
import { sessionLogAnalytics } from './strength-sport-session-runner.engine';
import { scoreCheckin } from './strength-sport-planner-pro.engine';

export type ClosedLoopKindSS = 'info' | 'warn' | 'stop';

export interface ClosedLoopItemSS {
  id: string;
  kind: ClosedLoopKindSS;
  /** Волна 16 (P2-3): короткая русская подпись для UI (без сырых id). */
  label?: string;
  text: string;
  action?: 'replan' | 'checkin' | 'technique' | 'deload';
}

export interface ClosedLoopReportSS {
  items: ClosedLoopItemSS[];
  canScaleUp: boolean;
  blockers: string[];
  /** Волна 16 (P2-3): подписи блокеров (label или text) — UI печатает их, не сырые id. */
  blockerLabels: string[];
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

/** Волна 16 (P2-3): сигнал безопасности из сохранённой отметки боли/красных флагов. */
export interface ClosedLoopSafetySS {
  level: 'ok' | 'caution' | 'stop';
  reason: string;
}

export interface ClosedLoopOptionsSS {
  checkinScore?: number | null;
  /** Опционально: фиксированный nowMs для детерминизма sessionLogAnalytics (7д-окно). */
  nowMs?: number;
  /** Волна 16 (P2-3): stop/caution блокируют повышение; ok/null — без изменений. */
  safety?: ClosedLoopSafetySS | null;
}

function exerciseNameInPlanSS(plan: StrengthSportPlan, exerciseId: string): string | null {
  try {
    for (const wk of plan?.weeksData || []) {
      for (const sess of wk.sessions || []) {
        for (const ex of sess.exercises || []) {
          if (ex && ex.id === exerciseId && typeof ex.name === 'string' && ex.name.trim()) return ex.name.trim();
        }
      }
    }
  } catch {
    /* план может быть неполным в UI-моках */
  }
  return null;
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
      const exerciseId = id.slice('backoff_'.length);
      const quoted = /«([^»]+)»/.exec(text)?.[1]?.trim();
      const exerciseName = quoted || exerciseNameInPlanSS(plan, exerciseId) || exerciseId;
      items.push({ id, kind: 'warn', label: `низкий make: ${exerciseName}`, text, action: 'replan' });
    } else if (id === 'top_band') {
      items.push({ id, kind: 'warn', label: 'зона ≥90%: низкий make', text, action: 'technique' });
    } else if (id === 'volume_drop') {
      items.push({ id, kind: 'info', label: 'объём 7д упал', text });
    } else {
      // любые будущие advisories — info без блокировки (консервативно).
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
        label: 'чек-ин: низкая готовность',
        text: `Последний недельный чек-ин: ${scored.score}/5 — scoreCheckin советует делод; рассмотрите разгрузку и обсудите с тренером.`,
        action: 'deload',
      });
    }
  }

  // Волна 16 (P2-3): сохранённая отметка боли/красные флаги.
  // stop — жёсткий блок (kind 'stop'), caution — warn с блокировкой повышения.
  const safety = opts?.safety;
  if (safety && (safety.level === 'stop' || safety.level === 'caution')) {
    const reason = String(safety.reason ?? '').trim() || 'сработал сигнал безопасности/боли';
    if (safety.level === 'stop') {
      items.push({
        id: 'safety_stop',
        kind: 'stop',
        label: 'безопасность: стоп',
        text: `Стоп по безопасности/боли: ${reason}`,
      });
    } else {
      items.push({
        id: 'safety_caution',
        kind: 'warn',
        label: 'безопасность: осторожно',
        text: `Осторожно по безопасности/боли: ${reason}`,
      });
    }
  }

  const blockers: string[] = [];
  const blockerLabels: string[] = [];
  for (const item of items) {
    if ((item.kind === 'warn' || item.kind === 'stop') && !blockers.includes(item.id)) {
      blockers.push(item.id);
      blockerLabels.push(item.label || item.text);
    }
  }
  const canScaleUp = blockers.length === 0;
  // Политика skipped: пропуски не попытки и не дают advisories sessionLogAnalytics;
  // журнал только из skipped-записей — не «пустой» (totalSets=0, но skippedSets>0).
  const noLogs = analytics.totalSets === 0 && analytics.skippedSets === 0;
  const note =
    noLogs && items.length === 0
      ? CLOSED_LOOP_EMPTY_NOTE
      : noLogs
        ? `журнала пока нет — сигналов журнала нет; ${CLOSED_LOOP_NOTE}`
        : CLOSED_LOOP_NOTE;

  return { items, canScaleUp, blockers, blockerLabels, note };
}
