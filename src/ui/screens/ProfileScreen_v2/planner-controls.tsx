/**
 * planner-controls.tsx — нативные безопасные контролы для планёра и режима
 * тренера (вместо `<select>` и `<input type="checkbox">`, которые в APK-WebView
 * выглядят крошечными и неудобны пальцем).
 *
 * Listbox повторяет паттерн заметок/журнала (`ProfileNotesTab`):
 *  • кнопка-триггер 44px с `aria-haspopup="listbox"` и текущим значением
 *    (в атрибуте `value` — как у `<select>`, чтобы старые проверки значения
 *    продолжали работать);
 *  • список опций 44px с `role="listbox"` / `role="option"` и `aria-selected`;
 *  • стрелки/Home/End двигают активную опцию, Enter/Space выбирают, Escape и
 *    тап снаружи закрывают, фокус возвращается на триггер, аппаратная «назад»
 *    (APK, LIFO) закрывает открытый список раньше экрана.
 */
import React, { useEffect, useId, useRef, useState } from 'react';
import { colors, withAlpha } from './ui';
import { useAndroidBackHandler } from '../../../core/use-android-back';

export interface PlannerSelectOption {
  value: string;
  label: string;
}

type ButtonAttrs = React.ButtonHTMLAttributes<HTMLButtonElement>;

/** `data-planner` / `data-coach` хук на кнопке: имена с дефисом JSX не проверяет. */
const hookAttrs = (plannerHook?: string, coachHook?: string): ButtonAttrs => {
  const attrs: Record<string, string> = {};
  if (plannerHook) attrs['data-planner'] = plannerHook;
  if (coachHook) attrs['data-coach'] = coachHook;
  return attrs as unknown as ButtonAttrs;
};

export const PlannerSelect: React.FC<{
  value: string;
  options: readonly PlannerSelectOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  /** data-planner="<hook>" на триггере; опции — "<hook>-option". */
  plannerHook?: string;
  /** data-coach="<hook>" на триггере; опции — "<hook>-option". */
  coachHook?: string;
  id?: string;
  placeholder?: string;
  disabled?: boolean;
  accent?: string;
  /** Стиль обёртки (флекс-размеры в строке формы). */
  style?: React.CSSProperties;
  /** Доп. стиль триггера (отступы/ширина). */
  triggerStyle?: React.CSSProperties;
}> = ({
  value,
  options,
  onChange,
  ariaLabel,
  plannerHook,
  coachHook,
  id,
  placeholder,
  disabled = false,
  accent = '#60a5fa',
  style,
  triggerStyle,
}) => {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [triggerFocused, setTriggerFocused] = useState(false);
  const [focusedOptionIndex, setFocusedOptionIndex] = useState<number | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listId = useId();
  const selectedIndex = options.findIndex((o) => o.value === value);
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : null;
  const optionHook = plannerHook ? `${plannerHook}-option` : coachHook ? `${coachHook}-option` : undefined;
  const optionId = (index: number): string => `${listId}-option-${index}`;
  const activeOptionId =
    options.length > 0 ? optionId(Math.min(Math.max(activeIndex, 0), options.length - 1)) : undefined;
  const optionAttrs = (index: number): ButtonAttrs => {
    const attrs: Record<string, string | undefined> = {
      'data-value': options[index]?.value,
      'data-active': index === activeIndex ? 'true' : undefined,
    };
    if (plannerHook && optionHook) attrs['data-planner'] = optionHook;
    if (coachHook && optionHook) attrs['data-coach'] = optionHook;
    return attrs as unknown as ButtonAttrs;
  };

  useEffect(() => {
    if (!open) return;
    setActiveIndex(selectedIndex >= 0 && selectedIndex < options.length ? selectedIndex : 0);
    setFocusedOptionIndex(null);
    // options.length — чтобы не переставлять активную опцию на каждый новый массив.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, selectedIndex, options.length]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (event: Event) => {
      const wrap = wrapRef.current;
      const target = event.target as Node | null;
      if (wrap && target && wrap.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', onOutside);
    document.addEventListener('click', onOutside);
    return () => {
      document.removeEventListener('pointerdown', onOutside);
      document.removeEventListener('click', onOutside);
    };
  }, [open]);

  const closeList = (returnFocus: boolean) => {
    setOpen(false);
    setFocusedOptionIndex(null);
    if (returnFocus) triggerRef.current?.focus();
  };

  // Аппаратная «назад» в APK закрывает открытый список, а не экран под ним.
  useAndroidBackHandler(open, () => closeList(true));

  const selectIndex = (index: number) => {
    const option = options[index];
    if (!option) return;
    onChange(option.value);
    setOpen(false);
    setFocusedOptionIndex(null);
    triggerRef.current?.focus();
  };

  const moveActive = (next: number) => {
    if (options.length === 0) return;
    const clamped = Math.max(0, Math.min(options.length - 1, next));
    setActiveIndex(clamped);
    const el = optionRefs.current[clamped];
    if (el && typeof el.focus === 'function') el.focus();
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (disabled) return;
    const key = event.key;
    if (!open) {
      if (key === 'ArrowDown' || key === 'ArrowUp') {
        if (options.length === 0) return;
        event.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (key === 'ArrowDown') {
      event.preventDefault();
      moveActive(activeIndex + 1);
    } else if (key === 'ArrowUp') {
      event.preventDefault();
      moveActive(activeIndex - 1);
    } else if (key === 'Home') {
      event.preventDefault();
      moveActive(0);
    } else if (key === 'End') {
      event.preventDefault();
      moveActive(options.length - 1);
    } else if (key === 'Enter' || key === ' ' || key === 'Spacebar') {
      event.preventDefault();
      const idx = activeIndex >= 0 && activeIndex < options.length ? activeIndex : Math.max(0, selectedIndex);
      selectIndex(idx);
    } else if (key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeList(true);
    }
  };

  const onBlur = (event: React.FocusEvent<HTMLDivElement>) => {
    if (!open) return;
    const next = event.relatedTarget as Node | null;
    if (next && wrapRef.current?.contains(next)) return;
    setOpen(false);
  };

  return (
    <div
      ref={wrapRef}
      data-planner-select="wrap"
      style={{ position: 'relative', display: 'flex', flexDirection: 'column', minWidth: 0, ...style }}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
    >
      <button
        ref={triggerRef}
        id={id}
        type="button"
        value={value}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? activeOptionId : undefined}
        data-value={value}
        data-open={open ? 'true' : 'false'}
        data-focused={triggerFocused ? 'true' : undefined}
        className="planner-select-trigger"
        {...hookAttrs(plannerHook, coachHook)}
        onFocus={() => setTriggerFocused(true)}
        onBlur={() => setTriggerFocused(false)}
        onClick={() => {
          if (disabled) return;
          if (open) setOpen(false);
          else setOpen(true);
        }}
        style={{
          minHeight: 44,
          minWidth: 44,
          borderRadius: 12,
          padding: '10px 12px',
          fontSize: 13.5,
          fontWeight: 700,
          color: '#fff',
          background: 'rgba(255,255,255,0.06)',
          border: `1px solid ${open ? withAlpha(accent, '99') : 'rgba(255,255,255,0.12)'}`,
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          cursor: disabled ? 'default' : 'pointer',
          textAlign: 'left',
          width: '100%',
          fontFamily: 'inherit',
          opacity: disabled ? 0.6 : 1,
          ...triggerStyle,
          // Видимое кольцо фокуса (в т.ч. focus-visible с клавиатуры): без
          // подавления outline, поверх любого triggerStyle.
          ...(triggerFocused
            ? {
                outline: `2px solid ${withAlpha(accent, 'cc')}`,
                outlineOffset: 2,
                boxShadow: `0 0 0 4px ${withAlpha(accent, '33')}`,
              }
            : null),
        }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {selectedOption ? selectedOption.label : (placeholder ?? value)}
        </span>
        <span aria-hidden="true" style={{ fontSize: 10, color: colors.textSubtle, flexShrink: 0 }}>
          {open ? '▴' : '▾'}
        </span>
      </button>
      {open && (
        <div
          id={listId}
          role="listbox"
          aria-label={ariaLabel}
          aria-activedescendant={activeOptionId}
          data-planner-select="listbox"
          style={{
            marginTop: 6,
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            maxHeight: 260,
            overflowY: 'auto',
            padding: 4,
            borderRadius: 12,
            border: '1px solid rgba(255,255,255,0.12)',
            background: colors.bgSolid,
            zIndex: 20,
          }}
        >
          {options.map((o, index) => {
            const active = o.value === value;
            const highlighted = index === activeIndex;
            const focused = focusedOptionIndex === index;
            return (
              <button
                key={o.value}
                ref={(el) => {
                  optionRefs.current[index] = el;
                }}
                id={optionId(index)}
                type="button"
                role="option"
                aria-selected={active}
                tabIndex={highlighted ? 0 : -1}
                data-focused={focused ? 'true' : undefined}
                className="planner-select-option"
                {...optionAttrs(index)}
                onFocus={() => {
                  setActiveIndex(index);
                  setFocusedOptionIndex(index);
                }}
                onBlur={() => setFocusedOptionIndex((prev) => (prev === index ? null : prev))}
                onClick={() => selectIndex(index)}
                style={{
                  minHeight: 44,
                  textAlign: 'left',
                  padding: '8px 10px',
                  borderRadius: 10,
                  border: `1px solid ${
                    active ? withAlpha(accent, '66') : highlighted ? withAlpha(accent, '55') : 'transparent'
                  }`,
                  background: active
                    ? withAlpha(accent, '20')
                    : highlighted
                      ? withAlpha(accent, '14')
                      : 'rgba(255,255,255,0.03)',
                  color: '#fff',
                  fontSize: 12.5,
                  fontWeight: active ? 800 : 600,
                  cursor: 'pointer',
                  flexShrink: 0,
                  fontFamily: 'inherit',
                  // Клавиатурно-активная опция подсвечена, фокус — кольцом.
                  boxShadow: highlighted ? `inset 0 0 0 1px ${withAlpha(accent, '66')}` : undefined,
                  ...(focused
                    ? {
                        outline: `2px solid ${withAlpha(accent, 'cc')}`,
                        outlineOffset: -2,
                      }
                    : null),
                }}
              >
                {o.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

/**
 * Чекбокс-строка 44px без нативного `<input type="checkbox">`: кнопка с
 * `role="checkbox"` / `aria-checked`, видимая галочка и подпись-содержимое.
 */
export const PlannerCheckButton: React.FC<{
  checked: boolean;
  onChange: () => void;
  children: React.ReactNode;
  trailing?: React.ReactNode;
  /** Показывать `trailing` всегда, а не только у отмеченного пункта. */
  trailingAlways?: boolean;
  plannerHook?: string;
  coachHook?: string;
  ariaLabel?: string;
  accent?: string;
  /** Доп. data-* атрибуты (data-id и т.п.) — кладутся на кнопку. */
  extraData?: Record<string, string>;
  style?: React.CSSProperties;
}> = ({
  checked,
  onChange,
  children,
  trailing,
  trailingAlways = false,
  plannerHook,
  coachHook,
  ariaLabel,
  accent = '#22d3ee',
  extraData,
  style,
}) => (
  <button
    type="button"
    role="checkbox"
    aria-checked={checked}
    aria-label={ariaLabel}
    onClick={onChange}
    {...hookAttrs(plannerHook, coachHook)}
    {...(extraData as unknown as ButtonAttrs)}
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: 9,
      width: '100%',
      minHeight: 44,
      padding: '8px 10px',
      borderRadius: 10,
      border: '1px solid transparent',
      background: 'transparent',
      color: 'rgba(255,255,255,0.88)',
      fontSize: 12.5,
      fontWeight: 600,
      textAlign: 'left',
      cursor: 'pointer',
      fontFamily: 'inherit',
      ...style,
    }}
  >
    <span
      aria-hidden="true"
      style={{
        flexShrink: 0,
        width: 22,
        height: 22,
        borderRadius: 7,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: 12,
        fontWeight: 900,
        lineHeight: 1,
        border: `1px solid ${checked ? withAlpha(accent, 'cc') : 'rgba(255,255,255,0.28)'}`,
        background: checked ? withAlpha(accent, '33') : 'transparent',
        color: accent,
      }}
    >
      {checked ? '✓' : ''}
    </span>
    <span style={{ flex: 1, minWidth: 0 }}>{children}</span>
    {(trailingAlways || checked) && trailing}
  </button>
);
