/**
 * DesktopKpiCard.tsx — KPI-карточка Windows-оболочки: подпись, значение с
 * единицей, дельта с тоном, пояснение и иконка. Чисто презентационная.
 */

import React from 'react';

export interface DesktopKpiCardProps {
  id?: string;
  label: string;
  value: React.ReactNode;
  unit?: string;
  sub?: string;
  delta?: { value: string; tone: 'up' | 'down' | 'flat' };
  icon?: React.ReactNode;
  accent?: boolean;
  className?: string;
}

export const DesktopKpiCard: React.FC<DesktopKpiCardProps> = ({
  id,
  label,
  value,
  unit,
  sub,
  delta,
  icon,
  accent,
  className,
}) => (
  <article className={'d-kpi2' + (accent ? ' is-accent' : '') + (className ? ' ' + className : '')} data-kpi={id}>
    {icon ? <span className="d-kpi2-icon">{icon}</span> : null}
    <div className="d-kpi2-label">{label}</div>
    <div className="d-kpi2-value">
      {value}
      {unit ? <span className="d-kpi2-unit">{unit}</span> : null}
    </div>
    {delta ? (
      <span className="d-kpi2-delta" data-tone={delta.tone}>
        {delta.value}
      </span>
    ) : null}
    {sub ? <div className="d-kpi2-sub">{sub}</div> : null}
  </article>
);
