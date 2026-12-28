/**
 * diagnostic-studio-adapters.ts — ленивый реестр адаптеров этапов студии.
 *
 * Каждое направление грузит свой адаптер (и его движки) отдельным чанком
 * только когда пользователь открыл этап. Оболочка студии остаётся лёгкой и
 * не тянет шесть диагностических движков в общий бандл.
 */
import type { DiagDirectionId } from './diagnostic-studio-model';
import type { DiagDirectionSnapshot } from './diagnostic-studio-stages';

const LOADERS: Record<DiagDirectionId, (now: Date) => Promise<DiagDirectionSnapshot>> = {
  bb: (now) => import('./diagnostic-studio-adapter-bb').then((m) => m.buildBbSnapshot(now)),
  movement: (now) => import('./diagnostic-studio-adapter-movement').then((m) => m.buildMovementSnapshot(now)),
  wl: (now) => import('./diagnostic-studio-adapter-wl').then((m) => m.buildWlSnapshot(now)),
  strongman: (now) => import('./diagnostic-studio-adapter-sm').then((m) => m.buildSmSnapshot(now)),
  arm: (now) => import('./diagnostic-studio-adapter-arm').then((m) => m.buildArmSnapshot(now)),
  armlift: (now) => import('./diagnostic-studio-adapter-armlift').then((m) => m.buildArmliftSnapshot(now)),
};

export async function loadDirectionSnapshot(
  id: DiagDirectionId,
  now: Date = new Date(),
): Promise<DiagDirectionSnapshot> {
  return LOADERS[id](now);
}
