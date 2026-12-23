/**
 * SetNoteField.tsx — заметка к подходу с локальным черновиком.
 *
 * Как текстовые поля подхода: ввод живёт в локальном state листа и уходит
 * родителю в ref (`onDraft`) на каждый символ, `onCommit` — на blur/Enter.
 * Иначе каждый набранный символ перерисовывал весь SessionPlayer.
 * Лимит 200 символов — тот же, что принимает живая сессия/виджет.
 */

import React, { useEffect, useRef, useState } from 'react';

export const SET_NOTE_MAX = 200;

export interface SetNoteFieldProps {
  /** Текущее значение из родителя. */
  value: string;
  /** Зафиксировать значение (blur/Enter): пустая строка — заметку стёрли. */
  onCommit: (value: string) => void;
  /**
   * Черновик на каждый символ — ТОЛЬКО в ref родителя, без setState.
   * Нужен кнопке «OK» и хоткею Space/Enter: они пишут подход, не дожидаясь blur.
   */
  onDraft?: (value: string) => void;
  ariaLabel: string;
  placeholder?: string;
  style?: React.CSSProperties;
}

const clampNote = (raw: string): string => String(raw ?? '').slice(0, SET_NOTE_MAX);

export const SetNoteField = React.memo(function SetNoteField({
  value,
  onCommit,
  onDraft,
  ariaLabel,
  placeholder,
  style,
}: SetNoteFieldProps) {
  const [draft, setDraft] = useState(() => clampNote(value));
  // Свежий onDraft без перезапуска эффекта синхронизации.
  const onDraftRef = useRef(onDraft);
  onDraftRef.current = onDraft;

  // Внешнее значение (правка сета/восстановление сессии) перетирает черновик.
  useEffect(() => {
    setDraft(clampNote(value));
  }, [value]);

  const commit = () => {
    const next = clampNote(draft);
    setDraft(next);
    onDraftRef.current?.(next);
    onCommit(next);
  };

  return (
    <input
      type="text"
      value={draft}
      maxLength={SET_NOTE_MAX}
      placeholder={placeholder}
      aria-label={ariaLabel}
      style={{ ...style, minHeight: 48 }}
      onChange={(e) => {
        const raw = clampNote(e.target.value);
        setDraft(raw);
        onDraftRef.current?.(raw);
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
