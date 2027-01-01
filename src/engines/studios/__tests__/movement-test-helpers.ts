import { movementModeById, type MovementModeProfile } from '../../../data/studios/movement-profiles';

/** Профиль режима для тестов (бросает, если id неизвестен). */
export function moveProfileForTest(id: string): MovementModeProfile {
  const p = movementModeById(id);
  if (!p) throw new Error(`Unknown movement profile: ${id}`);
  return p;
}
