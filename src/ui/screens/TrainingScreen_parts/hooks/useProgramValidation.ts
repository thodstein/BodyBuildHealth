/**
 * useProgramValidation — отложенная (дебаунс) валидация программы для отображения.
 *
 * Полный validateProgram на 52-недельной программе прогоняет все недели/сессии/блоки
 * и считается через computePlanQualityFor → analyzeManualVolume. На каждую правку
 * текстового поля это лишняя работа, поэтому визуальные бейджи/список валидации
 * обновляются через delayMs после последней правки.
 *
 * Исключения:
 *  - `immediate` (шаг «Недели») — синхронный свежий расчёт на каждый рендер;
 *  - `flush()` — принудительный синхронный пересчёт (сохранение, «Далее: Итог»);
 *  - сохранение в ProgramEditorView всё равно валидирует цель синхронно.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { UserProgram, ValidationIssue } from '../../../../engines/user-program/user-program.types';
import { validateProgram } from '../../../../engines/user-program/program-store';

function safeValidate(program: UserProgram): ValidationIssue[] {
  try {
    return validateProgram(program);
  } catch {
    return [];
  }
}

interface ValidationSnapshot {
  program: UserProgram;
  issues: ValidationIssue[];
}

export function useProgramValidation(
  program: UserProgram,
  options: { immediate?: boolean; delayMs?: number } = {},
): {
  issues: ValidationIssue[];
  flush: () => ValidationIssue[];
  record: (program: UserProgram, issues: ValidationIssue[]) => void;
} {
  const { immediate = false, delayMs = 280 } = options;
  const latestProgramRef = useRef(program);
  latestProgramRef.current = program;

  const [snapshot, setSnapshot] = useState<ValidationSnapshot>(() => ({
    program,
    // В immediate-режиме (шаг «Недели») синхронный снимок считается ниже одним useMemo.
    issues: immediate ? [] : safeValidate(program),
  }));
  // Последний известный снимок (включая синхронный из шага «Недели»), чтобы при
  // переходе между шагами не показывать более старый результат.
  const latestSnapshotRef = useRef<ValidationSnapshot>(snapshot);
  const timerRef = useRef<number | null>(null);

  const syncSnapshot = useMemo(
    () => (immediate ? { program, issues: safeValidate(program) } : null),
    [immediate, program],
  );
  if (syncSnapshot) latestSnapshotRef.current = syncSnapshot;

  useEffect(() => {
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (immediate) return;
    if (latestSnapshotRef.current.program === program) return;
    const target = program;
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      const issues = safeValidate(target);
      const next = { program: target, issues };
      latestSnapshotRef.current = next;
      setSnapshot(next);
    }, delayMs);
    return () => {
      if (timerRef.current != null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [program, immediate, delayMs]);

  const flush = useCallback((): ValidationIssue[] => {
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const currentProgram = latestProgramRef.current;
    if (latestSnapshotRef.current.program === currentProgram) return latestSnapshotRef.current.issues;
    const issues = safeValidate(currentProgram);
    const next = { program: currentProgram, issues };
    latestSnapshotRef.current = next;
    setSnapshot(next);
    return issues;
  }, []);

  /** Принять уже посчитанный синхронно результат (например, из handleSave), без повторного обхода. */
  const record = useCallback((target: UserProgram, issues: ValidationIssue[]) => {
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const next = { program: target, issues };
    latestSnapshotRef.current = next;
    setSnapshot(next);
  }, []);

  const known = latestSnapshotRef.current;
  const currentSnapshot =
    syncSnapshot ?? (known.program === program ? known : snapshot.program === program ? snapshot : null);
  const issues = currentSnapshot ? currentSnapshot.issues : known.issues;
  return { issues, flush, record };
}
