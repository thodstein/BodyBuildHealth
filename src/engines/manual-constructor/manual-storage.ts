/**
 * manual-storage.ts — центральный реестр ключей и безопасные обёртки для ручного конструктора.
 * Убирает дублирующие try/catch по 15+ местам, даёт единую точку для миграций и quota-fallback.
 */

export const MANUAL_STORAGE_KEYS = {
  USER_PROGRAMS: 'he_user_programs',
  MACROCYCLE_DESIGNS: 'he_macrocycle_designs',
  BB_MACRO: 'he_bb_macro',
  PL_MACRO: 'he_pl_macro',
  PROGRAM_FAV: 'he_program_fav',
  CYCLE_FAV: 'he_cycle_fav',
  BB_BOARD_MODE: 'he_bb_board_mode',
  BB_HOW_COLLAPSED: 'he_bb_how_collapsed',
  EDITOR_HISTORY: 'he_editor_history',
  PL_RUNTIME: 'he_pl_runtime',
  ANNUAL_BLOCK_PENDING: 'he_annual_block_pending',
  ANNUAL_TRAINING_PLAN: 'he_annual_training_plan_v1',
  CARDIO_KCAL_NOTE: 'he_cardio_kcal_note',
  EDITOR_STEP: 'he_editor_step',
  MANUAL_MODE: 'he_manual_mode',
  MANUAL_ONBOARDING_DONE: 'he_manual_onboarding_done',
  MANUAL_QUICK_COLLAPSED: 'he_manual_quick_collapsed',
  TRAINING_GOALS: 'he_training_goals',
  HABITS: 'he_habits',
  CHECKIN_LATEST: 'he_checkin_latest',
  PREP_VARIANTS: 'he_manual_prep_variants_v1',
} as const;

export type ManualStorageKey = (typeof MANUAL_STORAGE_KEYS)[keyof typeof MANUAL_STORAGE_KEYS];

/** Безопасное чтение JSON из localStorage с fallback. */
export function safeGetJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw == null) return fallback;
    const parsed = JSON.parse(raw);
    return parsed as T;
  } catch {
    return fallback;
  }
}

/** Безопасная запись JSON — при QuotaExceeded чистит старые программы/дизайны/годовые сценарии и пробует снова. */
export function safeSetJSON(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    const isQuota = e instanceof DOMException && e.name === 'QuotaExceededError';
    // В тестах jsdom QuotaExceeded может быть обычной Error — считаем любую ошибку записи поводом попробовать очистку
    if (isQuota || e instanceof Error) {
      try {
        let freed = false;
        // he_user_programs здесь не режем: молчаливое удаление 21–30-й программы без
        // evictedIds/очистки истории — потеря данных. Квоту для программ разруливает
        // trySaveUserProgram (лимит 30 + честный отказ), а этот фолбэк чистит только
        // второстепенные ключи.
        // 1) he_macrocycle_designs: cap 10 (новые в конце списка — saveDesign пушит в хвост)
        const rawDesigns = localStorage.getItem(MANUAL_STORAGE_KEYS.MACROCYCLE_DESIGNS);
        if (rawDesigns) {
          const arr = JSON.parse(rawDesigns);
          if (Array.isArray(arr) && arr.length > 10) {
            localStorage.setItem(MANUAL_STORAGE_KEYS.MACROCYCLE_DESIGNS, JSON.stringify(arr.slice(-10)));
            freed = true;
          }
        }
        // 2) he_annual_scenarios: cap 6 (новые в НАЧАЛЕ списка — saveAnnualScenario prepend)
        const rawScen = localStorage.getItem('he_annual_scenarios');
        if (rawScen) {
          const arr = JSON.parse(rawScen);
          if (Array.isArray(arr) && arr.length > 6) {
            localStorage.setItem('he_annual_scenarios', JSON.stringify(arr.slice(0, 6)));
            freed = true;
          }
        }
        // 4) чистка старых he_editor_history (оставляем 20)
        const rawHist = localStorage.getItem(MANUAL_STORAGE_KEYS.EDITOR_HISTORY);
        if (rawHist) {
          try {
            const hist = JSON.parse(rawHist);
            if (hist && Array.isArray(hist.past) && hist.past.length > 20) {
              hist.past = hist.past.slice(-20);
              localStorage.setItem(MANUAL_STORAGE_KEYS.EDITOR_HISTORY, JSON.stringify(hist));
              freed = true;
            }
          } catch {
            /* ignore hist parse */
          }
        }
        if (freed) {
          try {
            localStorage.setItem(key, JSON.stringify(value));
            return true;
          } catch {
            /* still full */
          }
        }
      } catch {
        /* ignore */
      }
      if (isQuota) return false;
    }
    return false;
  }
}

/** Удалить ключ. */
export function safeRemove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** Размер занятого storage (для диагностики). */
export function storageBytesFor(keys: string[]): number {
  let total = 0;
  for (const k of keys) {
    try {
      const v = localStorage.getItem(k);
      if (v) total += v.length * 2; // utf16 approx
    } catch {
      /* ignore */
    }
  }
  return total;
}

/** Подписка на изменения ключей из другой вкладки (storage event). Возвращает unsubscribe. */
export function subscribeStorage(keys: string[], cb: (key: string) => void): () => void {
  const handler = (e: StorageEvent) => {
    if (e.key && keys.includes(e.key)) cb(e.key);
  };
  try {
    window.addEventListener('storage', handler);
  } catch {
    /* ignore */
  }
  return () => {
    try {
      window.removeEventListener('storage', handler);
    } catch {
      /* ignore */
    }
  };
}
