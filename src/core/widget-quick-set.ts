/**
 * widget-quick-set.ts — отложенный «+ Сет» из виджета «Тренировка».
 *
 * Нативный тап открывает приложение с target=training_quick. Раньше JS слал
 * одно событие `he-workout-quick-set` через 700 мс после перехода: на холодном
 * старте (WebView + ленивый TrainingScreen/SessionPlayer грузятся дольше)
 * событие прилетало до подписки и терялось — приложение открывалось, а подход
 * не записывался. Поэтому намерение храним в sessionStorage (как
 * `he:open-workout-once`) и потребляем один раз, когда плеер реально
 * смонтирован; событие остаётся будильником для уже открытого плеера.
 *
 * Метка времени + TTL: если переход сорвался (быстрый «назад», нет плана),
 * старое намерение не выстрелит при следующем открытии проведения спустя
 * минуты.
 */
export const PENDING_QUICK_SET_KEY = 'he:pending-quick-set';
export const PENDING_QUICK_SET_TTL_MS = 120_000;

function storage(): Storage | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    return sessionStorage;
  } catch {
    return null;
  }
}

function removeKey(): void {
  const s = storage();
  if (!s) return;
  try {
    s.removeItem(PENDING_QUICK_SET_KEY);
  } catch {
    /* приватный режим — намерение необязательно */
  }
}

/** Свежее необработанное намерение? Протухшее/битое значение удаляем. */
function readFresh(now: number): boolean {
  const s = storage();
  if (!s) return false;
  let raw: string | null = null;
  try {
    raw = s.getItem(PENDING_QUICK_SET_KEY);
  } catch {
    return false;
  }
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw);
    const ts = Number((parsed as { ts?: unknown } | null)?.ts);
    if (!Number.isFinite(ts) || now - ts > PENDING_QUICK_SET_TTL_MS || now - ts < -60_000) {
      removeKey();
      return false;
    }
    return true;
  } catch {
    // legacy/plain-значение без метки считаем свежим (старые сборки/тесты)
    return true;
  }
}

/** Запомнить намерение «записать следующий подход» (тап «+ Сет» по виджету). */
export function markPendingQuickSet(now: number = Date.now()): void {
  const s = storage();
  if (!s) return;
  try {
    s.setItem(PENDING_QUICK_SET_KEY, JSON.stringify({ ts: now }));
  } catch {
    /* приватный режим */
  }
}

/** Есть ли свежее необработанное намерение (не удаляет). */
export function hasPendingQuickSet(now: number = Date.now()): boolean {
  return readFresh(now);
}

/**
 * Забрать намерение один раз: true — это первый потребитель, ключ удалён.
 * Второй вызов (например, отложенный эффект после события-будильника) даст
 * false и не запишет подход дважды.
 */
export function consumePendingQuickSet(now: number = Date.now()): boolean {
  if (!readFresh(now)) return false;
  removeKey();
  return true;
}

/** Снять намерение (пользователь сам записал подход/закрыл плеер). */
export function clearPendingQuickSet(): void {
  removeKey();
}
