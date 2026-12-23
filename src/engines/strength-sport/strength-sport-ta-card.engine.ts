/**
 * strength-sport-ta-card.engine.ts — тайминг и карточные правила IWF для попыток ТА.
 *
 * Источник: IWF TCRR 2025 §6.6.7-6.6.12 (официальный PDF, зеркало
 * worldlift.org/iwf/docs/iwf-tcrr.pdf; сверено с переводом TCRR 2025):
 *  - 6.6.7: 1 минута (60 с) от вызова до начала попытки; 2 минуты (120 с),
 *    если спортсмен выполняет два подхода подряд; предупреждающий сигнал
 *    за 30 с после старта и за 30 с до конца;
 *  - 6.6.10: повышение — подписать карточку до последнего вызова; понижение —
 *    только пока таймер спортсмена не запущен; изменения заявленных первых
 *    попыток после взвешивания входят в те же 2 изменения;
 *  - 6.6.11: последний вызов — за 30 с до конца;
 *  - 6.6.12: подпись карточки даёт 2 изменения; в 2-минутной ситуации
 *    декларация должна быть дана в первые 30 с, иначе право на 2 изменения
 *    теряется и остаётся только автопрогрессия.
 *
 * Движок только советует/проверяет карточку; веса не меняет.
 * Константы таймера совпадают с OWLCMS (athleteTimerOneMinute=60000,
 * athleteTimerTwoMinutes=120000, athleteTimerFinalWarning=30000).
 */

export const IWF_TIME_ALLOWANCE_SEC = 60;
export const IWF_TIME_ALLOWANCE_FOLLOWING_SELF_SEC = 120;
export const IWF_FINAL_CALL_SEC = 30;
export const IWF_MAX_WEIGHT_CHANGES = 2;
export const IWF_CARD_SOURCE =
  'IWF TCRR 2025 §6.6.7-6.6.12 (1/2 мин, последний вызов 30 с, 2 изменения; OWLCMS timer constants)';

export interface AttemptCardInput {
  /** Два подхода подряд у одного спортсмена → 2 минуты (TCRR 6.6.7). */
  followingSelf?: boolean;
  /** В 2-минутной ситуации декларация дана в первые 30 с (TCRR 6.6.12). */
  declaredWithin30s?: boolean;
  /** Сколько изменений веса уже использовано в карточке (0-2). */
  changesUsed?: number;
  requestedChange?: 'increase' | 'decrease' | 'none';
  /** Таймер спортсмена уже запущен — уменьшать вес нельзя (TCRR 6.6.10). */
  timerStarted?: boolean;
}

export interface AttemptCardGuide {
  timeAllowanceSec: 60 | 120;
  finalCallSec: number;
  /** Моменты предупреждающих сигналов, секунды от старта. */
  warningSec: number[];
  maxChanges: number;
  changesLeft: number;
  canChange: boolean;
  canDecrease: boolean;
  /** В 2-минутной ситуации декларация пропущена → 2 изменения потеряны. */
  lostChanges: boolean;
  warnings: string[];
  note: string;
  source: string;
}

export function buildAttemptCardGuide(input: AttemptCardInput = {}): AttemptCardGuide {
  const followingSelf = input.followingSelf === true;
  const allowance: 60 | 120 = followingSelf ? IWF_TIME_ALLOWANCE_FOLLOWING_SELF_SEC : IWF_TIME_ALLOWANCE_SEC;
  const warningSec = Array.from(new Set([IWF_FINAL_CALL_SEC, allowance - IWF_FINAL_CALL_SEC])).sort((a, b) => a - b);
  const usedRaw = Number(input.changesUsed ?? 0);
  const changesUsed = Number.isFinite(usedRaw) ? Math.max(0, Math.min(IWF_MAX_WEIGHT_CHANGES, Math.trunc(usedRaw))) : 0;
  const lostChanges = followingSelf && input.declaredWithin30s === false;
  const changesLeft = lostChanges ? 0 : Math.max(0, IWF_MAX_WEIGHT_CHANGES - changesUsed);
  const canChange = changesLeft > 0;
  const timerStarted = input.timerStarted === true;
  const requested = input.requestedChange ?? 'none';
  const canDecrease = canChange && !timerStarted && requested !== 'increase';

  const warnings: string[] = [];
  if (lostChanges) {
    warnings.push(
      'Декларация не дана в первые 30 с 2-минутного подхода — право на 2 изменения потеряно, остаётся автопрогрессия +1 кг (TCRR 6.6.12).',
    );
  } else if (changesLeft === 0) {
    warnings.push('Использованы оба изменения веса — дальше только автопрогрессия +1 кг (TCRR 6.6.10/6.6.12).');
  }
  if (requested === 'decrease' && timerStarted) {
    warnings.push('Уменьшение веса запрещено: таймер спортсмена уже запущен (TCRR 6.6.10).');
  }
  if (requested === 'decrease' && !canChange) {
    warnings.push('Уменьшение веса недоступно: изменения в карточке исчерпаны (TCRR 6.6.10/6.6.12).');
  }

  return {
    timeAllowanceSec: allowance,
    finalCallSec: IWF_FINAL_CALL_SEC,
    warningSec,
    maxChanges: IWF_MAX_WEIGHT_CHANGES,
    changesLeft,
    canChange,
    canDecrease,
    lostChanges,
    warnings,
    note:
      '1 мин (2 мин при двух подходах подряд); последний вызов за 30 с; 2 изменения в карточке; ' +
      'первая декларация после взвешивания входит в эти 2 изменения; уменьшение — только до старта таймера.',
    source: IWF_CARD_SOURCE,
  };
}

/** Короткая строка для UI: «1:00 · 2 изменения · последний вызов 0:30». */
export function attemptCardLine(input: AttemptCardInput = {}, locale: 'ru' | 'en' = 'ru'): string {
  const g = buildAttemptCardGuide(input);
  const mm = Math.floor(g.timeAllowanceSec / 60);
  const ss = String(g.timeAllowanceSec % 60).padStart(2, '0');
  if (locale === 'en') {
    return `${mm}:${ss} · ${g.maxChanges} changes · last call 0:${g.finalCallSec}`;
  }
  return `${mm}:${ss} · ${g.maxChanges} изменения · последний вызов 0:${g.finalCallSec}`;
}
