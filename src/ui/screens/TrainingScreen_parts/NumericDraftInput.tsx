/**
 * NumericDraftInput — числовой <input type="number"> с локальным строковым черновиком.
 *
 * Позволяет стереть поле и набрать новое число/дробь без клампа на каждый символ:
 *  - live: валидное конечное число коммитится сразу (кламп в [min,max], integer → Math.round),
 *    но draft хранит сырой ввод (чтобы «75»/«9999» можно было добрать);
 *  - commit на blur/Enter: число клампится и коммитится, только если отличается от value;
 *    пусто → emptyTo='undefined' коммитит undefined («не задано»), иначе поле
 *    возвращается к прежнему значению (revert) без вызова onCommit.
 */
import React, { useEffect, useRef, useState } from 'react';

export interface NumericDraftInputProps {
  value: number | undefined;
  onCommit: (value: number | undefined) => void;
  min?: number;
  max?: number;
  step?: number | string;
  integer?: boolean;
  live?: boolean;
  emptyTo?: 'undefined' | 'revert';
  disabled?: boolean;
  style?: React.CSSProperties;
  ariaLabel?: string;
  title?: string;
  placeholder?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  className?: string;
}

function parseDraftNumber(raw: string): number | null {
  const t = raw.trim().replace(',', '.');
  // Пустая строка / промежуточные «-», «.», «-.» — не число: ждём продолжения ввода.
  if (t === '' || t === '-' || t === '+' || t === '.' || t === '-.' || t === '+.') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export const NumericDraftInput: React.FC<NumericDraftInputProps> = ({
  value,
  onCommit,
  min,
  max,
  step,
  integer = false,
  live = false,
  emptyTo = 'revert',
  disabled,
  style,
  ariaLabel,
  title,
  placeholder,
  inputMode,
  className,
}) => {
  const format = (v: number | undefined): string => (v != null && Number.isFinite(v) ? String(v) : '');
  const [draft, setDraft] = useState<string>(() => format(value));
  // Последнее значение, отправленное live-коммитом: его эхо в value не должно
  // затирать сырой draft (иначе «12» превращалось бы в «1»).
  const lastLiveCommitRef = useRef<number | null>(null);

  useEffect(() => {
    if (lastLiveCommitRef.current !== null && value === lastLiveCommitRef.current) {
      lastLiveCommitRef.current = null;
      return;
    }
    lastLiveCommitRef.current = null;
    setDraft(format(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const clampValue = (n: number): number => {
    let v = integer ? Math.round(n) : n;
    if (min !== undefined && v < min) v = min;
    if (max !== undefined && v > max) v = max;
    return v;
  };

  const commit = () => {
    const parsed = parseDraftNumber(draft);
    if (parsed === null) {
      if (draft.trim() === '' && emptyTo === 'undefined') {
        if (value !== undefined) onCommit(undefined);
        setDraft('');
        return;
      }
      // Пустое/недописанное значение без emptyTo='undefined' — возвращаем прежнее.
      setDraft(format(value));
      return;
    }
    const next = clampValue(parsed);
    if (next !== value) onCommit(next);
    setDraft(String(next));
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setDraft(raw);
    if (!live) return;
    const parsed = parseDraftNumber(raw);
    if (parsed === null) return;
    const next = clampValue(parsed);
    // Ввод у границы (RIR уже 5, ввести «6»; отдых уже 3600, ввести «9…»):
    // значение не изменилось — не шлём лишний onCommit, иначе ломается
    // undo-коалесцинг у родителя (правка без изменений). Черновик остаётся
    // сырым, пользователь видит набранное до blur.
    if (next === value) return;
    lastLiveCommitRef.current = next;
    onCommit(next);
  };

  return (
    <input
      type="number"
      className={className}
      style={style}
      value={draft}
      min={min}
      max={max}
      step={step ?? (integer ? 1 : 'any')}
      disabled={disabled}
      aria-label={ariaLabel}
      title={title}
      placeholder={placeholder}
      inputMode={inputMode ?? (integer ? 'numeric' : 'decimal')}
      onChange={handleChange}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (document.activeElement === e.currentTarget) e.currentTarget.blur();
          else commit();
        }
      }}
    />
  );
};
