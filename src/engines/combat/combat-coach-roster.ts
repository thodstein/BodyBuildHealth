/**
 * combat-coach-roster.ts — P2-2: тренерский ростер поверх существующей
 * платформенной модели `data-space` (без дублирования coach-mode/PIN).
 * Только чтение: список пространств атлетов и активный атлет; переключение
 * остаётся в существующем ProfileCoachTab / athlete quick-switch.
 */
import { athleteSpacesByRecent, currentSpaceId, readRegistryFromStorage } from '../../core/data-space';

export interface CombatCoachRosterEntry {
  id: string;
  label: string;
  athleteId: string | null;
  active: boolean;
  lastOpenedAt: string | null;
}

/** Список атлетов-пространств (последние открытые первыми). Ошибки хранилища → []. */
export function loadCombatCoachRoster(): CombatCoachRosterEntry[] {
  try {
    const reg = readRegistryFromStorage();
    const active = currentSpaceId();
    return athleteSpacesByRecent(reg).map((s) => ({
      id: s.id,
      label: s.label,
      athleteId: s.athleteId ?? null,
      active: s.id === active,
      lastOpenedAt: s.lastOpenedAt ?? null,
    }));
  } catch {
    return [];
  }
}
