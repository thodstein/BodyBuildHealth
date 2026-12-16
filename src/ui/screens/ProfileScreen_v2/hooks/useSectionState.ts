/**
 * useSectionState — обёртка над useProfileSection с локальным буфером для
 * немедленного отображения изменений (auto-save идёт в фоне).
 *
 * Логика:
 * 1. Локальный state (`localValue`) обновляется сразу при вводе — мгновенный UI.
 * 2. После 500мс бездействия — debounce-flush: в профиль пишется ТОЛЬКО дифф
 *    изменившихся top-level ключей относительно снимка секции (несколько секций
 *    могут делить одну секцию `training` и не должны затирать поля друг друга).
 * 3. Перед записью создаётся snapshot для undo (с троттлингом, чтобы несколько
 *    одновременных сохранений не плодили промежуточные снапшоты).
 * 4. Pendings сбрасываются при unmount и на pagehide/visibilitychange(hidden),
 *    чтобы переключение вкладки не теряло ввод.
 * 5. Если `profileValue` изменился ВНЕШНЕ (другой таб, импорт) — синхронизируем локально,
 *    но только если нет pending локальных изменений (которые ещё не записаны).
 *
 * Реализация использует refs чтобы избежать stale closure в setTimeout.
 */
import { useState, useEffect, useRef, useCallback } from 'react';
import {
  useProfileSection,
  updateSection,
  pushSnapshot,
  hasStoredProfile,
  getFreshInstallSettings,
} from '../../../../core/profile-manager';
import { toastStore } from '../../../../core/toast';
import type { UnifiedSettings } from '../../../../core/types';

/** Стабильная пустая секция: пока he_profile_v2 не сохранён, UI не показывает демо-дефолты. */
const EMPTY_SECTION = {} as any;

function deepEqual(a: any, b: any): boolean {
  if (a === b) return true;
  if (a === null || b === null) return false;
  if (typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  for (const k of aKeys) {
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
    if (!deepEqual(a[k], b[k])) return false;
  }
  return true;
}

/**
 * Патч только из изменившихся top-level ключей секции.
 * Для вложенных объектов/массивов передаётся целиком новый ключ — updateSection
 * мержит секцию поверхностно ({ ...current, ...patch }), поэтому чужие ключи
 * (например, training.level при записи training.workMaxByExercise) сохраняются.
 * Удалённые/очищенные ключи передаются как undefined.
 */
export function buildSectionPatch(base: any, next: any): Record<string, any> {
  const patch: Record<string, any> = {};
  if (!next || typeof next !== 'object') return patch;
  const b = base && typeof base === 'object' ? base : {};
  const keys = new Set<string>([...Object.keys(b), ...Object.keys(next)]);
  for (const k of keys) {
    const inBase = Object.prototype.hasOwnProperty.call(b, k);
    const inNext = Object.prototype.hasOwnProperty.call(next, k);
    const bv = inBase ? b[k] : undefined;
    const nv = inNext ? next[k] : undefined;
    if (deepEqual(bv, nv)) continue;
    patch[k] = nv;
  }
  return patch;
}

const SNAPSHOT_THROTTLE_MS = 250;
let lastSnapshotAt = -Infinity;

/** Только для тестов: сброс троттлинга снапшотов между тестами. */
export function _resetSectionStateSnapshotThrottleForTests(): void {
  lastSnapshotAt = -Infinity;
}

function maybePushSnapshot(): void {
  try {
    const now = Date.now();
    if (now >= lastSnapshotAt && now - lastSnapshotAt < SNAPSHOT_THROTTLE_MS) return;
    lastSnapshotAt = now;
    pushSnapshot();
  } catch {}
}

export function useSectionState<K extends keyof UnifiedSettings>(
  section: K,
  delay = 500,
): [UnifiedSettings[K], (patch: Partial<UnifiedSettings[K]>) => void, UnifiedSettings[K]] {
  const [rawProfileValue] = useProfileSection(section);
  // Свежая установка: getProfile() для чтения отдаёт seeded-дефолты (нужны движкам),
  // но UI и первая запись должны быть честными — стартуем с пустой секции, кроме
  // реальных полей карточки тренера из активного пространства атлета.
  const freshRef = useRef<Partial<UnifiedSettings> | null>(null);
  if (freshRef.current === null) freshRef.current = getFreshInstallSettings();
  const freshSection = (freshRef.current as any)?.[section as string] ?? EMPTY_SECTION;
  const profileValue = (hasStoredProfile() ? rawProfileValue : freshSection) as UnifiedSettings[K];
  const [localValue, setLocalValue] = useState<UnifiedSettings[K]>(profileValue);

  // Refs для отслеживания актуального состояния без зависимостей в useEffect
  const isDirtyRef = useRef(false);
  const baseRef = useRef<UnifiedSettings[K]>(profileValue);
  const lastWrittenRef = useRef<UnifiedSettings[K]>(profileValue);
  const localValueRef = useRef<UnifiedSettings[K]>(localValue);
  const profileValueRef = useRef<UnifiedSettings[K]>(profileValue);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushRef = useRef<() => void>(() => {});

  // Keep refs in sync
  useEffect(() => {
    localValueRef.current = localValue;
  }, [localValue]);
  useEffect(() => {
    profileValueRef.current = profileValue;
  }, [profileValue]);

  // Сброс pending-изменений в профиль (диффом) + snapshot для undo.
  const flush = useCallback(() => {
    if (!isDirtyRef.current) return;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const next = localValueRef.current;
    const patch = buildSectionPatch(baseRef.current, next);
    if (Object.keys(patch).length === 0) {
      isDirtyRef.current = false;
      lastWrittenRef.current = next;
      baseRef.current = next;
      return;
    }
    try {
      maybePushSnapshot();
      updateSection(section, patch as Partial<UnifiedSettings[K]>);
    } catch (e) {
      // Запись не прошла (например, QuotaExceeded): НЕ помечаем сохранённым —
      // следующий flush (pagehide/unmount/правка) повторит запись целиком,
      // а пользователь увидит честное предупреждение вместо тихой потери.
      isDirtyRef.current = true;
      console.error('[useSectionState] save failed:', e);
      try {
        toastStore.warning('Не удалось сохранить изменения профиля: недостаточно места на устройстве');
      } catch {
        /* ignore */
      }
      return;
    }
    isDirtyRef.current = false;
    lastWrittenRef.current = next;
    baseRef.current = next;
  }, [section]);
  flushRef.current = flush;

  // Sync извне (другой таб, импорт, undo): если профиль изменился и локально нет pending —
  // обновляем local. Зависимость ТОЛЬКО от profileValue — не зацикливаемся на localValue.
  useEffect(() => {
    if (isDirtyRef.current) return;
    if (deepEqual(profileValue, localValueRef.current)) {
      baseRef.current = profileValue;
      return;
    }
    // Профиль изменился извне, локально нет pending изменений
    setLocalValue(profileValue);
    localValueRef.current = profileValue;
    lastWrittenRef.current = profileValue;
    baseRef.current = profileValue;
  }, [profileValue]);

  // Auto-save с debounce. Зависимость ТОЛЬКО от localValue.
  useEffect(() => {
    if (deepEqual(localValue, lastWrittenRef.current)) {
      isDirtyRef.current = false;
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      return;
    }
    // Анти-цикл: если локальное значение уже равно тому, что в профиле
    // (например, профиль перезаписан извне с тем же содержимым) — не пишем.
    if (deepEqual(localValue, profileValueRef.current)) {
      isDirtyRef.current = false;
      lastWrittenRef.current = localValue;
      baseRef.current = localValue;
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      return;
    }
    isDirtyRef.current = true;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      flushRef.current();
    }, delay);
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [localValue, section, delay]);

  // Не терять pending-ввод при уходе со вкладки/сворачивании/размонтировании.
  useEffect(() => {
    const flushNow = () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      flushRef.current();
    };
    const onPageHide = () => flushNow();
    const onVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') flushNow();
    };
    if (typeof window !== 'undefined') window.addEventListener('pagehide', onPageHide);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      if (typeof window !== 'undefined') window.removeEventListener('pagehide', onPageHide);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibilityChange);
      flushNow();
    };
  }, []);

  const update = useCallback((patch: Partial<UnifiedSettings[K]>) => {
    isDirtyRef.current = true;
    const next = { ...localValueRef.current, ...patch } as UnifiedSettings[K];
    localValueRef.current = next;
    setLocalValue(next);
  }, []);

  return [localValue, update, profileValue];
}
