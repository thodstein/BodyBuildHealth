/**
 * thermal-native.ts — нативный мост к PowerManager.getCurrentThermalStatus() (Android 10+/API 29+)
 * через плагин ThermalGuard. В web/jsdom/без плагина возвращает null — вызывающий код
 * использует латентностный Thermal Guard из live.ts (graceful fallback).
 */
import { registerPlugin } from '@capacitor/core';
import { isCapacitorNative } from './app-platform';

export type NativeThermalStatus = 'NONE' | 'LIGHT' | 'MODERATE' | 'SEVERE' | 'CRITICAL' | 'SHUTDOWN';

const VALID: ReadonlySet<string> = new Set(['NONE', 'LIGHT', 'MODERATE', 'SEVERE', 'CRITICAL', 'SHUTDOWN']);

/** Мапит сырой код PowerManager.THERMAL_STATUS_* (0..6) в статус. */
export function mapAndroidThermalStatus(raw: number): NativeThermalStatus {
  if (!Number.isFinite(raw)) return 'NONE';
  if (raw >= 5) return 'SHUTDOWN';
  if (raw === 4) return 'CRITICAL';
  if (raw === 3) return 'SEVERE';
  if (raw === 2) return 'MODERATE';
  if (raw === 1) return 'LIGHT';
  return 'NONE';
}

/** Ранг статуса для сравнения: выше = горячее. */
export const THERMAL_RANK: Record<NativeThermalStatus, number> = {
  NONE: 0,
  LIGHT: 1,
  MODERATE: 2,
  SEVERE: 3,
  CRITICAL: 4,
  SHUTDOWN: 5,
};

export function isThermalStatus(v: unknown): v is NativeThermalStatus {
  return typeof v === 'string' && VALID.has(v);
}

interface ThermalGuardPluginShape {
  getStatus(): Promise<{ status?: string; raw?: number; supported?: boolean }>;
}

/** Читает нативный thermalStatus (или null вне APK/при ошибке/по таймауту 400 мс). */
export async function readThermalStatus(): Promise<NativeThermalStatus | null> {
  try {
    if (!isCapacitorNative()) return null;
    const plugin = registerPlugin<ThermalGuardPluginShape>('ThermalGuard');
    if (!plugin || typeof plugin.getStatus !== 'function') return null;
    const res = await Promise.race([
      plugin.getStatus(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 400)),
    ]);
    if (!res) return null;
    if (isThermalStatus(res.status)) return res.status;
    if (typeof res.raw === 'number') return mapAndroidThermalStatus(res.raw);
    return null;
  } catch {
    return null;
  }
}
