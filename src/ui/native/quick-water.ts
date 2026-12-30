/**
 * quick-water.ts — быстрая запись воды +250 мл (вынесено из NativeFab).
 *
 * Один вход для FAB, Quick Sheet и командной палитры:
 *  • APK (нативный WebView): вода уходит в очередь виджета (`queueWaterMl`),
 *    её разберёт widget-sync при входе на Главную; мост виджета грузится лениво,
 *    чтобы TG/web-бандл не тянул плагин статически;
 *  • web/TG: запись сразу в канонический дневник воды `he_water_log`;
 *  • успех/ошибка — тост из toastStore (RU/EN). Haptics остаются в UI (NativeFab).
 */
import { isNativeApp } from '../../core/app-platform';
import { localIsoDate } from '../../core/local-date';
import { toastStore } from '../../core/toast';
import { getLocale } from '../../data/interactions-labels';

/** Порция быстрой воды, мл. */
export const QUICK_WATER_ML = 250;

const WATER_LOG_KEY = 'he_water_log';
const WATER_LOG_DAMAGED_KEY = 'he_water_log_damaged';
const WATER_DAY_CAP_ML = 10000;
const WATER_LOG_CAP_DAYS = 90;

export interface QuickWaterResult {
  ok: boolean;
  totalMl: number;
}

/**
 * Записать воду за сегодня в канонический дневник воды (`he_water_log`).
 *
 * Формат и лимиты — как у nutrition-tracker.engine.addWater / NutritionOverview:
 * массив `{ date: 'YYYY-MM-DD', amountMl }` по локальной дате, кап 10000 мл/день
 * и последние 90 записей. Ошибку записи (квота/запрет хранилища) не глотаем:
 * возвращаем `ok:false` и откатываем ключ к прежнему значению, чтобы вызывающий
 * не показывал ложный успех.
 */
export function appendWaterToday(ml: number): QuickWaterResult {
  const res = appendWaterInternal(ml);
  return { ok: res.ok, totalMl: res.totalMl };
}

/** Внутренний вариант с фактически добавленным объёмом (для честного тоста у капа). */
function appendWaterInternal(ml: number): QuickWaterResult & { addedMl: number } {
  const clean = Math.max(1, Math.min(2000, Math.round(Number.isFinite(ml) ? ml : QUICK_WATER_ML)));
  let prevRaw: string | null = null;
  let hadPrev = false;
  let corruptPrev = false;
  try {
    prevRaw = localStorage.getItem(WATER_LOG_KEY);
    hadPrev = prevRaw !== null;
    let entries: Record<string, unknown>[] = [];
    if (prevRaw) {
      let parsed: unknown = null;
      let parsedOk = true;
      try {
        parsed = JSON.parse(prevRaw);
      } catch {
        parsedOk = false;
      }
      const legacySingle =
        !!parsed && typeof parsed === 'object' && typeof (parsed as { date?: unknown }).date === 'string';
      if (!parsedOk || (!Array.isArray(parsed) && !legacySingle)) {
        // Битый JSON/неожиданный формат раньше навсегда блокировал запись воды:
        // каждое нажатие падало на parse и откатывало битый ключ обратно.
        // Сырьё сохраняем в резервный ключ (best-effort), лог начинаем с нуля.
        try {
          localStorage.setItem(WATER_LOG_DAMAGED_KEY, prevRaw);
        } catch {
          /* квота/приватный режим — резервная копия не должна мешать новой записи */
        }
        corruptPrev = true;
        entries = [];
      } else if (Array.isArray(parsed)) {
        entries = parsed.filter((e): e is Record<string, unknown> => !!e && typeof e === 'object');
      } else {
        // Старый/одиночный формат — переносим в массив, не теряя запись.
        entries = [parsed as Record<string, unknown>];
      }
    }
    const today = localIsoDate();
    const idx = entries.findIndex((e) => e.date === today);
    let totalMl: number;
    let beforeMl = 0;
    let next: Record<string, unknown>[];
    if (idx >= 0) {
      const current = Math.max(0, Math.round(Number(entries[idx].amountMl) || 0));
      beforeMl = current;
      // Не превышаем дневной кап и не уменьшаем уже записанное (если день выше капа).
      totalMl = Math.max(current, Math.min(WATER_DAY_CAP_ML, current + clean));
      next = entries.map((e, i) => (i === idx ? { ...e, date: today, amountMl: totalMl } : e));
    } else {
      totalMl = Math.min(WATER_DAY_CAP_ML, clean);
      next = [...entries, { date: today, amountMl: totalMl }];
    }
    const addedMl = Math.max(0, totalMl - beforeMl);
    localStorage.setItem(WATER_LOG_KEY, JSON.stringify(next.slice(-WATER_LOG_CAP_DAYS)));
    // Проверяем, что запись действительно легла (некоторые WebView молча
    // игнорируют setItem) — иначе нельзя показывать «записано».
    const savedRaw = localStorage.getItem(WATER_LOG_KEY);
    let saved = false;
    if (savedRaw) {
      try {
        const parsed = JSON.parse(savedRaw) as unknown;
        if (Array.isArray(parsed)) {
          const row = parsed.find((e) => e && typeof e === 'object' && (e as { date?: unknown }).date === today);
          saved = Math.round(Number((row as { amountMl?: unknown } | undefined)?.amountMl) || 0) === totalMl;
        }
      } catch {
        saved = false;
      }
    }
    if (!saved) throw new Error('water write not persisted');
    try {
      window.dispatchEvent(new Event('he-water-updated'));
    } catch {
      /* событие — удобство живого UI, запись уже в localStorage */
    }
    return { ok: true, totalMl, addedMl };
  } catch {
    // Откат: восстановить прежнее валидное значение ключа (или убрать новый ключ).
    // Битый JSON обратно не возвращаем: его сырьё уже пытались сохранить в
    // he_water_log_damaged, а сам ключ при ошибке записи не менялся.
    if (!corruptPrev) {
      try {
        if (hadPrev && prevRaw !== null) localStorage.setItem(WATER_LOG_KEY, prevRaw);
        else localStorage.removeItem(WATER_LOG_KEY);
      } catch {
        /* хранилище недоступно — откат невозможен */
      }
    }
    return { ok: false, totalMl: 0, addedMl: 0 };
  }
}

function quickWaterStrings() {
  if (getLocale() === 'en') {
    return {
      waterOk: (ml: number) => `💧 +${ml} ml — will count on Home`,
      waterSaved: (ml: number, total: number) => `💧 +${ml} ml — saved to water diary (today ${total} ml)`,
      waterGoalReached: (total: number) => `💧 Water goal reached (${total} ml)`,
      waterFail: 'Could not log water',
    };
  }
  return {
    waterOk: (ml: number) => `💧 +${ml} мл — учтём при входе на Главную`,
    waterSaved: (ml: number, total: number) => `💧 +${ml} мл — записано в дневник воды (сегодня ${total} мл)`,
    waterGoalReached: (total: number) => `💧 Дневная цель воды достигнута (${total} мл)`,
    waterFail: 'Не получилось записать воду',
  };
}

/**
 * Быстро записать порцию воды +250 мл текущей платформе и показать тост.
 * Никогда не бросает: ошибка очереди/хранилища → тост ошибки и `{ ok: false }`.
 * На APK `totalMl` = 0: локальный дневник воды обновит widget-sync при входе
 * на Главную, поэтому суммы за сегодня здесь честно нет.
 */
export async function logQuickWater(): Promise<QuickWaterResult> {
  const T = quickWaterStrings();
  try {
    if (isNativeApp()) {
      // APK: очередь виджета, при входе на Главную её разберёт widget-sync.
      // Ленивый импорт: TG/web-бандл виджет-мост статически не тянет.
      const { queueWaterMl } = await import('../../core/widget-bridge');
      const queued = await queueWaterMl(QUICK_WATER_ML);
      // -1 — native не принял запись (ok:false): успех не показываем.
      if (queued < 0) throw new Error('water queue rejected');
      toastStore.success(T.waterOk(QUICK_WATER_ML));
      return { ok: true, totalMl: 0 };
    }
    // Web/TG: пишем в реальный дневник воды (`he_water_log`), а не в
    // мёртвую очередь виджета, которую web не вычитывает. Фактически
    // добавленное считает сам appendWaterInternal (атомарно, без гонки чтения).
    const saved = appendWaterInternal(QUICK_WATER_ML);
    if (!saved.ok) throw new Error('water write failed');
    if (saved.addedMl > 0) toastStore.success(T.waterSaved(saved.addedMl, saved.totalMl));
    else toastStore.success(T.waterGoalReached(saved.totalMl));
    return { ok: true, totalMl: saved.totalMl };
  } catch {
    toastStore.error(T.waterFail);
    return { ok: false, totalMl: 0 };
  }
}
