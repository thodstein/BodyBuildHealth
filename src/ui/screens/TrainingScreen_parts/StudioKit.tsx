/** StudioKit.tsx — общие примитивы внутренних экранов студий (направление
 * «Тренировочный журнал мастера»). Только представление: без движков и расчётов.
 * Все классы scoped `.tstudio-*` (TrainingStudio.css), токены темы, 44px-цели,
 * клавиатура/ARIA. Никаких нативных select/checkbox.
 */
import React, { useEffect, useRef } from 'react';
import './TrainingStudio.css';

export interface MetricItem {
  label: string;
  value: React.ReactNode;
  unit?: string;
  hint?: string;
  tone?: 'neutral' | 'ok' | 'warn' | 'danger' | 'signal';
}

export const StudioWorkbench: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className,
}) => <div className={`tstudio-workbench ${className || ''}`.trim()}>{children}</div>;

export const StageTitle: React.FC<{ title: React.ReactNode; hint?: React.ReactNode; id?: string }> = ({
  title,
  hint,
  id,
}) => (
  <header>
    <h2 className="tstudio-stage-title" id={id}>
      {title}
    </h2>
    {hint ? <p className="tstudio-stage-title-hint">{hint}</p> : null}
  </header>
);

export const Worksheet: React.FC<{
  label: React.ReactNode;
  desc?: React.ReactNode;
  children: React.ReactNode;
  id?: string;
  className?: string;
}> = ({ label, desc, children, id, className }) => (
  <section className={`tstudio-worksheet ${className || ''}`.trim()} id={id}>
    <div className="tstudio-worksheet-label">
      <div className="tstudio-worksheet-label-n">{label}</div>
      {desc ? <div className="tstudio-worksheet-label-d">{desc}</div> : null}
    </div>
    <div className="tstudio-worksheet-body">{children}</div>
  </section>
);

export const MetricRow: React.FC<{ items: MetricItem[]; ariaLabel?: string }> = ({ items, ariaLabel }) => (
  <div className="tstudio-metrics" role="group" aria-label={ariaLabel}>
    {items.map((it, i) => (
      <div className="tstudio-metric" key={`${it.label}-${i}`}>
        <div className="tstudio-metric-k">{it.label}</div>
        <div className="tstudio-metric-v" data-tone={it.tone || 'neutral'}>
          {it.value}
          {it.unit ? <small>{it.unit}</small> : null}
        </div>
        {it.hint ? <div className="tstudio-metric-h">{it.hint}</div> : null}
      </div>
    ))}
  </div>
);

export const MetricFigure: React.FC<{
  value: React.ReactNode;
  unit?: string;
  label?: React.ReactNode;
  hint?: React.ReactNode;
  tone?: 'neutral' | 'ok' | 'warn' | 'danger' | 'signal';
}> = ({ value, unit, label, hint, tone }) => (
  <div className="tstudio-metric-figure" data-tone={tone || 'neutral'}>
    <div className="tstudio-metric-figure-v">
      {value}
      {unit ? <small>{unit}</small> : null}
    </div>
    {label ? <div className="tstudio-metric-figure-l">{label}</div> : null}
    {hint ? <div className="tstudio-metric-figure-l">{hint}</div> : null}
  </div>
);

export interface LedgerColumn<T> {
  key: string;
  label: React.ReactNode;
  align?: 'left' | 'right';
  render: (row: T, index: number) => React.ReactNode;
}

export function LedgerTable<T>({
  columns,
  rows,
  rowKey,
  activeKey,
  onRowClick,
  empty,
  ariaLabel,
  className,
}: {
  columns: LedgerColumn<T>[];
  rows: T[];
  rowKey: (row: T, index: number) => string;
  activeKey?: string;
  onRowClick?: (row: T) => void;
  empty?: React.ReactNode;
  ariaLabel?: string;
  className?: string;
}) {
  if (rows.length === 0) {
    return <div className="tstudio-empty">{empty || 'Нет данных для отображения.'}</div>;
  }
  return (
    <div className={`tstudio-ledger-wrap ${className || ''}`.trim()}>
      <table className="tstudio-ledger" aria-label={ariaLabel}>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" data-align={c.align || 'left'}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => {
            const key = rowKey(row, i);
            return (
              <tr
                key={key}
                data-active={activeKey != null && activeKey === key ? 'true' : undefined}
                data-clickable={onRowClick ? 'true' : undefined}
                tabIndex={onRowClick ? 0 : undefined}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                onKeyDown={
                  onRowClick
                    ? (e) => {
                        // Срабатывает только на самой строке, не на вложенных кнопках/полях.
                        if (e.target !== e.currentTarget) return;
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onRowClick(row);
                        }
                      }
                    : undefined
                }
              >
                {columns.map((c) => (
                  <td
                    key={c.key}
                    data-label={typeof c.label === 'string' ? c.label : c.key}
                    data-align={c.align || 'left'}
                  >
                    {c.render(row, i)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export interface SegTabItem<T extends string> {
  id: T;
  label: React.ReactNode;
  disabled?: boolean;
}

export function SegTextTabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  idPrefix,
  className,
}: {
  items: SegTabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  ariaLabel: string;
  idPrefix?: string;
  className?: string;
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeIndex = Math.max(
    0,
    items.findIndex((it) => it.id === value),
  );
  const focusAt = (idx: number) => {
    const n = items.length;
    if (!n) return;
    const next = ((idx % n) + n) % n;
    const el = refs.current[next];
    if (el) el.focus();
    if (!items[next].disabled && items[next].id !== value) onChange(items[next].id);
  };
  return (
    <div
      className={`tstudio-seg ${className || ''}`.trim()}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          focusAt(activeIndex + 1);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          focusAt(activeIndex - 1);
        } else if (e.key === 'Home') {
          e.preventDefault();
          focusAt(0);
        } else if (e.key === 'End') {
          e.preventDefault();
          focusAt(items.length - 1);
        }
      }}
    >
      {items.map((it, i) => {
        const selected = it.id === value;
        return (
          <button
            key={it.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={idPrefix ? `${idPrefix}-tab-${it.id}` : undefined}
            aria-controls={idPrefix ? `${idPrefix}-panel-${it.id}` : undefined}
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            disabled={it.disabled}
            className="tstudio-seg-tab"
            onClick={() => {
              if (!it.disabled) onChange(it.id);
            }}
          >
            {it.label}
          </button>
        );
      })}
    </div>
  );
}

export const Field: React.FC<{
  label?: React.ReactNode;
  hint?: React.ReactNode;
  children: React.ReactNode;
  htmlFor?: string;
}> = ({ label, hint, children, htmlFor }) => (
  <div className="tstudio-field">
    {label ? (
      <label className="tstudio-field-label" htmlFor={htmlFor}>
        {label}
      </label>
    ) : null}
    {children}
    {hint ? <div className="tstudio-field-hint">{hint}</div> : null}
  </div>
);

function clampNum(v: number, min?: number, max?: number): number {
  let out = v;
  if (typeof min === 'number' && Number.isFinite(min)) out = Math.max(min, out);
  if (typeof max === 'number' && Number.isFinite(max)) out = Math.min(max, out);
  return out;
}

export const Stepper: React.FC<{
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  label: string;
  unit?: string;
  disabled?: boolean;
}> = ({ value, onChange, min, max, step = 1, label, unit, disabled }) => {
  const set = (v: number) => {
    if (!Number.isFinite(v)) return;
    onChange(clampNum(Math.round(v * 1000) / 1000, min, max));
  };
  return (
    <div className="tstudio-inline-number" role="group" aria-label={`${label}: изменение`}>
      <button
        type="button"
        className="tstudio-stepper-btn"
        aria-label={`${label}: уменьшить`}
        disabled={disabled}
        onClick={() => set(value - step)}
      >
        −
      </button>
      <input
        type="number"
        inputMode="decimal"
        className="tstudio-inline-number-input"
        aria-label={label}
        value={Number.isFinite(value) ? value : ''}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={(e) => {
          const raw = e.target.value;
          if (raw === '') return;
          set(Number(raw));
        }}
      />
      {unit ? <span className="tstudio-inline-number-unit">{unit}</span> : null}
      <button
        type="button"
        className="tstudio-stepper-btn"
        aria-label={`${label}: увеличить`}
        disabled={disabled}
        onClick={() => set(value + step)}
      >
        +
      </button>
    </div>
  );
};

export const InlineNumber: React.FC<{
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  hint?: React.ReactNode;
}> = ({ label, value, onChange, min, max, step, unit, hint }) => (
  <Field label={label} hint={hint}>
    <Stepper value={value} onChange={onChange} min={min} max={max} step={step} label={label} unit={unit} />
  </Field>
);

export const InlineSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  children: React.ReactNode;
  closeLabel?: string;
}> = ({ open, onClose, title, children, closeLabel = 'Закрыть' }) => {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  // Колбэк закрытия — через ref, чтобы эффект не перезапускался на каждый рендер
  // (иначе фокус возвращался бы на первый элемент при вводе в поля).
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const prevActive = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    const focusables = (): HTMLElement[] => {
      const sheet = sheetRef.current;
      if (!sheet) return [];
      return Array.from(
        sheet.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'),
      ).filter((el) => !el.hasAttribute('disabled'));
    };
    // Начальный фокус — на первом элементе листа; закрытие возвращает фокус туда,
    // откуда лист открыли.
    const first = focusables()[0];
    if (first) first.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
        return;
      }
      if (e.key === 'Tab') {
        const list = focusables();
        if (list.length === 0) return;
        const idx = list.indexOf(document.activeElement as HTMLElement);
        const nextIdx = e.shiftKey
          ? idx <= 0
            ? list.length - 1
            : idx - 1
          : idx === -1 || idx === list.length - 1
            ? 0
            : idx + 1;
        e.preventDefault();
        list[nextIdx]?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      prevActive?.focus?.();
    };
  }, [open]);
  if (!open) return null;
  return (
    <div
      className="tstudio-sheet-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={sheetRef}
        className="tstudio-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : 'Лист'}
      >
        <div className="tstudio-sheet-head">
          <h3 className="tstudio-sheet-title">{title}</h3>
          <button type="button" className="tstudio-sheet-close" onClick={onClose}>
            {closeLabel}
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

export const StatusTag: React.FC<{
  tone?: 'neutral' | 'ok' | 'warn' | 'danger' | 'signal';
  children: React.ReactNode;
}> = ({ tone = 'neutral', children }) => (
  <span className="tstudio-status-tag" data-tone={tone}>
    {children}
  </span>
);

export const Note: React.FC<{
  tone?: 'neutral' | 'warn' | 'danger' | 'signal';
  source?: React.ReactNode;
  children: React.ReactNode;
}> = ({ tone = 'neutral', source, children }) => (
  <div className="tstudio-note" data-tone={tone} role={tone === 'danger' || tone === 'warn' ? 'note' : undefined}>
    {children}
    {source ? <span className="tstudio-note-src">Источник: {source}</span> : null}
  </div>
);

export const EmptyState: React.FC<{ title: React.ReactNode; hint?: React.ReactNode }> = ({ title, hint }) => (
  <div className="tstudio-empty">
    <p className="tstudio-empty-title">{title}</p>
    {hint ? <p className="tstudio-empty-hint">{hint}</p> : null}
  </div>
);

export const SkeletonLines: React.FC<{ lines?: number; label?: string }> = ({
  lines = 3,
  label = 'Загрузка раздела',
}) => (
  <div className="tstudio-skeleton" role="status" aria-label={label}>
    {Array.from({ length: Math.max(1, lines) }).map((_, i) => (
      <span key={i} />
    ))}
  </div>
);

export interface BarDatum {
  label: string;
  value: number;
}

export const BarChart: React.FC<{
  data: BarDatum[];
  unit?: string;
  ariaLabel: string;
  height?: number;
  formatValue?: (v: number) => string;
}> = ({ data, unit, ariaLabel, formatValue }) => {
  const max = data.reduce((m, d) => Math.max(m, Number.isFinite(d.value) ? d.value : 0), 0);
  const fmt = formatValue || ((v: number) => `${Math.round(v * 10) / 10}${unit ? ` ${unit}` : ''}`);
  const summary = data.map((d) => `${d.label}: ${fmt(d.value)}`).join('; ');
  return (
    <div>
      <div className="tstudio-barchart" role="img" aria-label={`${ariaLabel}. ${summary}`}>
        {data.map((d, i) => {
          const v = Number.isFinite(d.value) ? Math.max(0, d.value) : 0;
          const pct = max > 0 ? Math.max(2, Math.round((v / max) * 100)) : 2;
          return (
            <div className="tstudio-barchart-col" key={`${d.label}-${i}`} title={`${d.label}: ${fmt(d.value)}`}>
              <div className="tstudio-barchart-bar" style={{ height: `${pct}%` }} />
            </div>
          );
        })}
      </div>
      <div className="tstudio-barchart-labels" aria-hidden="true">
        {data.map((d, i) => (
          <span key={`${d.label}-l-${i}`}>{d.label}</span>
        ))}
      </div>
    </div>
  );
};

export const ZoneBar: React.FC<{
  min: number;
  max: number;
  value: number;
  minLabel?: string;
  maxLabel?: string;
  valueLabel?: string;
  ariaLabel: string;
}> = ({ min, max, value, minLabel, maxLabel, valueLabel, ariaLabel }) => {
  const span = Math.max(1, max - min);
  const lo = Math.max(0, Math.min(100, ((min - min) / span) * 100));
  const hi = 100;
  const marker = Math.max(0, Math.min(100, ((value - min) / span) * 100));
  return (
    <div className="tstudio-zonebar" role="img" aria-label={`${ariaLabel}: ${valueLabel || value}`}>
      <div className="tstudio-zonebar-track">
        <div className="tstudio-zonebar-range" style={{ left: `${lo}%`, width: `${Math.max(0, hi - lo)}%` }} />
        <div className="tstudio-zonebar-marker" style={{ left: `${marker}%` }} />
      </div>
      <div className="tstudio-zonebar-labels">
        <span>{minLabel ?? min}</span>
        <span>{valueLabel ?? value}</span>
        <span>{maxLabel ?? max}</span>
      </div>
    </div>
  );
};

export const ActionRow: React.FC<{ children: React.ReactNode; align?: 'left' | 'right' | 'between' }> = ({
  children,
  align = 'left',
}) => (
  <div
    className="tstudio-actionrow"
    style={
      align === 'right'
        ? { justifyContent: 'flex-end' }
        : align === 'between'
          ? { justifyContent: 'space-between' }
          : undefined
    }
  >
    {children}
  </div>
);
