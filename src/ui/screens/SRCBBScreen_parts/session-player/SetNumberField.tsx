/**
 * SetNumberField.tsx — число подхода (вес/повторы) с локальным черновиком.
 *
 * Раньше `<input type="number">` звал `setActual` на каждый символ: каждый
 * набранный знак перерисовывал весь SessionPlayer (дерево ~7 тыс. строк) и
 * запускал эффекты автосейва. Здесь ввод живёт в локальном state листа, а
 * родитель получает значение только на blur/Enter (или когда его меняет
 * степпер — внешнее значение синхронизирует черновик).
 */

import React, { useEffect, useRef, useState } from 'react';

export interface SetNumberFieldProps {
  /** Текущее значение из родителя. */
  value: number;
  /** Зафиксировать значение (blur/Enter). Вызывается один раз на жест. */
  onCommit: (value: number) => void;
  /**
   * Черновик на каждый символ — ТОЛЬКО в ref родителя, без setState.
   * Нужен хоткею Space/Enter и кнопке «OK»: они пишут подход, не дожидаясь blur.
   */
  onDraft?: (value: number | null) => void;
  ariaLabel: string;
  inputMode?: 'decimal' | 'numeric';
  /** Тип поля: вес — text+inputMode=decimal (number теряет «82.»), повторы — number. */
  type?: 'text' | 'number';
  min?: number;
  style?: React.CSSProperties;
}

/** Строка поля → число. Пустое/битое → null (черновик не коммитим, поле откатываем). */
export function parseSetNumberDraft(raw: string): number | null {
  const trimmed = String(raw ?? '')
    .trim()
    .replace(',', '.');
  if (!trimmed) return null;
  // Number('') === 0, поэтому пустоту отсекаем выше; '0.'/'5.' Number понимает.
  const n = Number(trimmed);
  if (!Number.isFinite(n)) return null;
  return n;
}

const displayValue = (value: number): string => (Number.isFinite(value) ? String(value) : '');

export const SetNumberField = React.memo(function SetNumberField({
  value,
  onCommit,
  onDraft,
  ariaLabel,
  inputMode = 'numeric',
  type = 'number',
  min,
  style,
}: SetNumberFieldProps) {
  const [draft, setDraft] = useState(() => displayValue(value));
  // Свежий onDraft без перезапуска эффекта синхронизации.
  const onDraftRef = useRef(onDraft);
  onDraftRef.current = onDraft;

  // Внешнее значение (степпер/пульт/правка) перетирает черновик — и в поле, и в ref родителя.
  useEffect(() => {
    setDraft(displayValue(value));
    onDraftRef.current?.(Number.isFinite(value) ? value : null);
  }, [value]);

  const commit = () => {
    const parsed = parseSetNumberDraft(draft);
    if (parsed === null) {
      // Пустое/битое поле не пишем нулём: возвращаем внешнее значение.
      setDraft(displayValue(value));
      onDraftRef.current?.(Number.isFinite(value) ? value : null);
      return;
    }
    const next = min != null ? Math.max(min, parsed) : parsed;
    setDraft(displayValue(next));
    onDraftRef.current?.(next);
    onCommit(next);
  };

  return (
    <input
      type={type}
      inputMode={inputMode}
      value={draft}
      aria-label={ariaLabel}
      style={{ ...style, minHeight: 48 }}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        onDraftRef.current?.(parseSetNumberDraft(raw));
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
