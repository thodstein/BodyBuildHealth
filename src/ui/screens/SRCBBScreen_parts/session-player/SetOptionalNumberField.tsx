/**
 * SetOptionalNumberField.tsx — необязательное число подхода (RIR/RPE/скорость).
 *
 * Как SetNumberField, но пустое поле — легальный ввод: «RIR нет данных»,
 * «RPE не оценён», «скорость не замеряли». Черновик живёт локально и уходит
 * родителю только в ref (`onDraft`), поэтому каждый символ не перерисовывает
 * SessionPlayer; `onCommit` (setActual/setVel) вызывается на blur/Enter.
 *
 * Внешнее значение синхронизирует поле, но НЕ создаёт «ввод» из подсказки
 * (RIR прошлой сессии): draft родителя пишется только после того, как
 * пользователь реально тронул поле.
 */

import React, { useEffect, useRef, useState } from 'react';
import { parseSetNumberDraft } from './SetNumberField';

export interface SetOptionalNumberFieldProps {
  /** Текущее значение из родителя; null/undefined — пусто. */
  value: number | null | undefined;
  /** Зафиксировать значение (blur/Enter); null — поле очищено. */
  onCommit: (value: number | null) => void;
  /**
   * Черновик на каждый символ — ТОЛЬКО в ref родителя, без setState.
   * Нужен кнопке «OK» и хоткею Space/Enter: они пишут подход, не дожидаясь blur.
   */
  onDraft?: (value: number | null) => void;
  ariaLabel: string;
  placeholder?: string;
  inputMode?: 'decimal' | 'numeric';
  type?: 'text' | 'number';
  min?: number;
  max?: number;
  style?: React.CSSProperties;
}

const displayValue = (value: number | null | undefined): string =>
  value != null && Number.isFinite(Number(value)) ? String(value) : '';

const clampValue = (value: number | null, min?: number, max?: number): number | null => {
  if (value == null) return null;
  let next = value;
  if (min != null) next = Math.max(min, next);
  if (max != null) next = Math.min(max, next);
  return next;
};

export const SetOptionalNumberField = React.memo(function SetOptionalNumberField({
  value,
  onCommit,
  onDraft,
  ariaLabel,
  placeholder,
  inputMode = 'numeric',
  type = 'text',
  min,
  max,
  style,
}: SetOptionalNumberFieldProps) {
  const [draft, setDraft] = useState(() => displayValue(value));
  // Свежий onDraft без перезапуска эффекта синхронизации.
  const onDraftRef = useRef(onDraft);
  onDraftRef.current = onDraft;
  // Пользователь уже трогал поле: только тогда внешнее значение переписывает
  // черновик родителя. Подсказка на монтировании — не ввод.
  const touchedRef = useRef(false);

  // Внешнее значение (RPE-пилюля/пульт/правка) перетирает видимый черновик.
  useEffect(() => {
    setDraft(displayValue(value));
    if (touchedRef.current) {
      onDraftRef.current?.(clampValue(value == null ? null : Number(value), min, max));
    }
  }, [value, min, max]);

  const read = (raw: string): number | null => clampValue(parseSetNumberDraft(raw), min, max);

  const commit = () => {
    touchedRef.current = true;
    const parsed = read(draft);
    setDraft(displayValue(parsed));
    onDraftRef.current?.(parsed);
    onCommit(parsed);
  };

  return (
    <input
      type={type}
      inputMode={inputMode}
      value={draft}
      placeholder={placeholder}
      aria-label={ariaLabel}
      style={{ ...style, minHeight: 48 }}
      onChange={(e) => {
        const raw = e.target.value;
        touchedRef.current = true;
        setDraft(raw);
        onDraftRef.current?.(read(raw));
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commit();
        }
      }}
    />
  );
});
