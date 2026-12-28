/**
 * bb-hub-controls.tsx — W6: общие контролы хаба ББ-диагностики (вынесены при разрезе).
 *
 * BbCheckCard / BbNum / BbSheetSelect / bbNum жили внутри BBDiagnosticsHub и
 * требовались вынесенному скрининг-табу. Перенос БЕЗ изменений поведения.
 * Скин «Blackline Lab» — классы `bb-lab-*` из `bb-hub-lab.css` (scoped в студии).
 */
import React, { useState, useEffect } from "react";

/** Компактная кнопка-карточка вместо галочки (44px, АПК-тап). */
export const BbCheckCard: React.FC<{
  active: boolean;
  title: string;
  desc?: string;
  onToggle: () => void;
  accent?: string;
}> = ({ active, title, desc, onToggle, accent = "var(--dl-accent)" }) => (
  <button
    type="button"
    role="switch"
    aria-checked={active}
    aria-pressed={active}
    aria-label={title}
    data-bb="check-card"
    data-on={active ? "1" : "0"}
    onClick={onToggle}
    className={`bb-lab-check${active ? " is-on" : ""}`}
    style={
      accent === "var(--dl-accent)"
        ? undefined
        : ({ ["--bb-acc"]: accent } as React.CSSProperties)
    }
  >
    <span aria-hidden="true" className="bb-lab-check__box">
      {active ? "✓" : ""}
    </span>
    <span className="bb-lab-check__text">
      {title}
      {desc ? <span className="bb-lab-check__desc">{desc}</span> : null}
    </span>
  </button>
);

/**
 * Русская десятичная запятая: keyboard inputMode="decimal" на RU-раскладке отдаёт «5,5»,
 * а parseFloat резал её до 5 (КТС 12,5 → 12). Один парсер на все поля хаба.
 */
export const bbNum = (v: string | number | null | undefined): number | null => {
  const n =
    typeof v === "number" ? v : parseFloat(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const posNum = (v: string | number | null | undefined): number | null => {
  const n = bbNum(v);
  return n != null && n > 0 ? n : null;
};

/** Красивое числовое поле: подпись + инпут 44px/16px + степпер. */
export const BbNum: React.FC<{
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  width?: number | string;
  step?: number;
  testId?: string;
}> = ({
  label,
  value,
  onChange,
  placeholder,
  width = "100%",
  step,
  testId,
}) => (
  // <span>, а не <label>: внутри есть кнопки −/+, а <button> внутри <label> —
  // невалидная вложенность и двойной клик (тап по «+» фокусировал инпут и поднимал
  // клавиатуру). Имя поля для скринридера задано через aria-label у input.
  <span data-bb="num-field" className="bb-lab-num">
    <span className="bb-lab-num__label">{label}</span>
    <span className="bb-lab-num__row">
      {step ? (
        <button
          type="button"
          data-bb="num-minus"
          aria-label={`Уменьшить ${label}`}
          className="bb-lab-num__btn bb-lab-num__btn--minus"
          onClick={() => {
            const n = bbNum(value);
            onChange(
              n != null
                ? String(Math.max(0, Math.round((n - step) * 10) / 10))
                : "",
            );
          }}
        >
          −
        </button>
      ) : null}
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        inputMode="decimal"
        data-bb="num-input"
        data-testid={testId}
        aria-label={label}
        className="bb-lab-num__input"
        style={width === "100%" ? undefined : { width }}
      />
      {step ? (
        <button
          type="button"
          data-bb="num-plus"
          aria-label={`Увеличить ${label}`}
          className="bb-lab-num__btn bb-lab-num__btn--plus"
          onClick={() => {
            const n = bbNum(value);
            onChange(
              n != null
                ? String(Math.round((n + step) * 10) / 10)
                : String(step),
            );
          }}
        >
          +
        </button>
      ) : null}
    </span>
  </span>
);

/** Красивый попап-выбор вместо нативного селекта (кнопка 44px + шит). */
export const BbSheetSelect: React.FC<{
  label: string;
  value: string;
  options: Array<{ id: string; label: string; hint?: string }>;
  onChange: (id: string) => void;
  testId?: string;
}> = ({ label, value, options, onChange, testId }) => {
  const [open, setOpen] = useState(false);
  const cur = options.find((o) => o.id === value) || null;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <span data-bb="sheet-select" className="bb-lab-select">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${label}: ${cur ? cur.label : "не выбрано"}`}
        data-bb="sheet-trigger"
        data-testid={testId}
        onClick={() => setOpen((o) => !o)}
        className="bb-lab-select__trigger"
      >
        <span className="bb-lab-select__label">{label}</span>
        <span className="bb-lab-select__value">
          {cur ? cur.label : "— выбери —"}
        </span>
        <span aria-hidden="true" className="bb-lab-select__caret">
          ▾
        </span>
      </button>
      {open && (
        <span
          data-bb="sheet-backdrop"
          className="bb-lab-select__backdrop"
          onClick={() => setOpen(false)}
        >
          <span
            role="dialog"
            aria-modal="true"
            aria-label={label}
            data-bb="sheet-card"
            className="bb-lab-select__card"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="bb-lab-select__grip" aria-hidden="true" />
            <span className="bb-lab-select__title">{label}</span>
            {options.map((o) => (
              <button
                key={o.id}
                type="button"
                aria-pressed={value === o.id}
                data-bb="sheet-option"
                data-active={value === o.id ? "1" : "0"}
                onClick={() => {
                  onChange(o.id);
                  setOpen(false);
                }}
                className={`bb-lab-select__opt${value === o.id ? " is-active" : ""}`}
              >
                <span aria-hidden="true" className="bb-lab-select__dot">
                  {value === o.id ? "●" : ""}
                </span>
                <span className="bb-lab-select__opt-text">
                  {o.label}
                  {o.hint ? (
                    <span className="bb-lab-select__opt-hint">{o.hint}</span>
                  ) : null}
                </span>
              </button>
            ))}
            <button
              type="button"
              data-bb="sheet-done"
              onClick={() => setOpen(false)}
              className="dl-btn dl-btn--primary bb-lab-select__done"
            >
              Готово
            </button>
          </span>
        </span>
      )}
    </span>
  );
};
