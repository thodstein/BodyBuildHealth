/**
 * useCountUp.ts — визуальный count-up чисел (движение 2.3, §5.6): анимация
 * 0 → target через requestAnimationFrame, 600 мс, easeOutCubic. Отключается
 * при reduced-motion (`data-motion="reduced"` на `<html>` или
 * `prefers-reduced-motion: reduce`), `disabled`, нечисловом target и в
 * неактивной панели сплита (`useDesktopPaneActive` из DesktopWorkspaceRoot) —
 * тогда rAF не запускается и сразу возвращается target. При смене target
 * анимация стартует с текущего показанного значения; rAF отменяется при
 * размонтировании и при деактивации панели.
 */

import { useEffect, useRef, useState } from 'react';
import { useDesktopPaneActive } from './DesktopWorkspaceRoot';

export interface CountUpOptions {
  durationMs?: number;
  disabled?: boolean;
}

export const COUNT_UP_DEFAULT_DURATION_MS = 600;

/** Чистый помощник: значение между from и to при прогрессе 0..1 (easeOutCubic). */
export function countUpValue(from: number, to: number, progress: number): number {
  const p = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0;
  const eased = 1 - Math.pow(1 - p, 3);
  return from + (to - from) * eased;
}

function isReducedMotion(): boolean {
  if (typeof document !== 'undefined' && document.documentElement.getAttribute('data-motion') === 'reduced') {
    return true;
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches === true;
    } catch {
      return false;
    }
  }
  return false;
}

function normalizeDuration(durationMs: number | undefined): number {
  return typeof durationMs === 'number' && Number.isFinite(durationMs) && durationMs >= 0
    ? durationMs
    : COUNT_UP_DEFAULT_DURATION_MS;
}

export function useCountUp(target: number, opts?: CountUpOptions): number {
  const disabled = opts?.disabled === true;
  const durationMs = normalizeDuration(opts?.durationMs);
  const paneActive = useDesktopPaneActive();
  const targetValid = Number.isFinite(target);
  const instant = !targetValid || disabled || !paneActive || isReducedMotion();

  const [value, setValue] = useState<number>(() => (instant ? target : 0));
  const valueRef = useRef<number>(value);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (!Number.isFinite(target)) {
      valueRef.current = target;
      setValue(target);
      return;
    }
    if (disabled || !paneActive || isReducedMotion()) {
      valueRef.current = target;
      setValue(target);
      return;
    }
    const from = valueRef.current;
    if (from === target) return;

    let startTs: number | null = null;
    let done = false;
    const tick = (ts: number) => {
      if (done) return;
      if (startTs === null) startTs = ts;
      const elapsed = Math.max(0, ts - startTs);
      const progress = durationMs <= 0 ? 1 : Math.min(1, elapsed / durationMs);
      if (progress >= 1) {
        done = true;
        rafRef.current = null;
        valueRef.current = target;
        setValue(target);
        return;
      }
      const next = countUpValue(from, target, progress);
      valueRef.current = next;
      setValue(next);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      done = true;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [target, durationMs, disabled, paneActive]);

  return instant ? target : value;
}
