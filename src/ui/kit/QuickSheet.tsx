/**
 * QuickSheet.tsx — быстрый лист «＋» Lumen Ledger (волна UI-W1).
 *
 * Строится на GlassSheet: сетка быстрых действий (запись еды/воды/тренировки…)
 * и список переходов на вторичные экраны. Только презентация: клик вызывает
 * onSelect пункта, закрытие листа остаётся за вызывающим кодом.
 */
import React from 'react';
import { GlassSheet } from './GlassSheet';
import { Icon } from './Icon';

export interface QuickSheetItem {
  id: string;
  icon: string;
  label: string;
  hint?: string;
  onSelect: () => void;
}

export interface QuickSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  actionsTitle: string;
  linksTitle: string;
  actions: QuickSheetItem[];
  links: QuickSheetItem[];
  closeLabel?: string;
  testId?: string;
}

export const QuickSheet: React.FC<QuickSheetProps> = ({
  open,
  onClose,
  title,
  actionsTitle,
  linksTitle,
  actions,
  links,
  closeLabel,
  testId,
}) => (
  <GlassSheet open={open} onClose={onClose} title={title} closeLabel={closeLabel} className="lx-qsheet" testId={testId}>
    {actions.length > 0 ? (
      <section className="lx-qsheet__section">
        <h3 className="lx-qsheet__section-title">{actionsTitle}</h3>
        <div className="lx-qsheet__grid" role="group" aria-label={actionsTitle}>
          {actions.map((item) => (
            <button
              key={item.id}
              type="button"
              className="lx-qsheet__action"
              data-quick={item.id}
              onClick={() => item.onSelect()}
            >
              <span className="lx-qsheet__action-icon" aria-hidden="true">
                <Icon name={item.icon} size={22} />
              </span>
              <span className="lx-qsheet__action-label">{item.label}</span>
              {item.hint ? <span className="lx-qsheet__action-hint">{item.hint}</span> : null}
            </button>
          ))}
        </div>
      </section>
    ) : null}
    {links.length > 0 ? (
      <section className="lx-qsheet__section">
        <h3 className="lx-qsheet__section-title">{linksTitle}</h3>
        <div className="lx-qsheet__links" role="group" aria-label={linksTitle}>
          {links.map((item) => (
            <button
              key={item.id}
              type="button"
              className="lx-qsheet__link"
              data-quick-link={item.id}
              onClick={() => item.onSelect()}
            >
              <Icon name={item.icon} size={20} className="lx-qsheet__link-icon" />
              <span className="lx-qsheet__link-label">{item.label}</span>
              <Icon name="chevronRight" size={18} className="lx-qsheet__link-chevron" />
            </button>
          ))}
        </div>
      </section>
    ) : null}
  </GlassSheet>
);
