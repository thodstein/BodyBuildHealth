/**
 * StatRuler.tsx — линейка показаний под заголовком экрана: 3–5 ключевых чисел
 * с оверлайн-подписями, табличными цифрами и тоном. Семантика dl/dt/dd.
 */
import React from 'react';

export type StatTone = 'neutral' | 'accent' | 'ok' | 'warn' | 'danger' | 'info';

export interface StatItem {
  id?: string;
  label: string;
  value: React.ReactNode;
  hint?: string;
  tone?: StatTone;
}

export interface StatRulerProps {
  items: StatItem[];
  ariaLabel?: string;
  className?: string;
}

export const StatRuler: React.FC<StatRulerProps> = ({ items, ariaLabel = 'Ключевые показатели', className }) => {
  if (items.length === 0) return null;
  const cls = ['lx-ruler', className || ''].filter(Boolean).join(' ');
  return (
    <dl className={cls} aria-label={ariaLabel} data-lx-ruler>
      {items.map((it, i) => (
        <div
          key={it.id ?? `${it.label}-${i}`}
          className="lx-ruler__item"
          data-tone={it.tone && it.tone !== 'neutral' ? it.tone : undefined}
        >
          <dt className="lx-ruler__label">{it.label}</dt>
          <dd className="lx-ruler__value lx-num">{it.value}</dd>
          {it.hint && <dd className="lx-ruler__hint">{it.hint}</dd>}
        </div>
      ))}
    </dl>
  );
};
