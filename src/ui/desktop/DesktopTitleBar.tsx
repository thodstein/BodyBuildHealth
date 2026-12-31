/**
 * DesktopTitleBar.tsx — верхняя панель Windows-версии (Precision Glass
 * Workspace §11.4.2).
 *
 * Слева: марка, история назад/вперёд активной вкладки и крошки «Раздел ›
 * Подраздел». Центр: триггер палитры команд (Ctrl+K). Справа: слот
 * приложения, быстрое действие и распорка под системные кнопки окна.
 */

import React from 'react';
import { pick, useLocale } from '../../data/interactions-labels';
import { DesktopIcon } from './DesktopIcons';

export interface DesktopTitleBarProps {
  activeLabel: string;
  activeLabelEn?: string;
  /** Подраздел крошек (например, «Дневник») — необязателен. */
  subLabel?: string;
  subLabelEn?: string;
  /** Клик по крошке раздела — возврат к корню раздела (кнопка вместо span). */
  onCrumbSection?: () => void;
  onOpenPalette: () => void;
  onBack: () => void;
  onForward: () => void;
  canBack: boolean;
  canForward: boolean;
  onQuickAdd: () => void;
  rightSlot?: React.ReactNode;
}

export const DesktopTitleBar: React.FC<DesktopTitleBarProps> = ({
  activeLabel,
  activeLabelEn,
  subLabel,
  subLabelEn,
  onCrumbSection,
  onOpenPalette,
  onBack,
  onForward,
  canBack,
  canForward,
  onQuickAdd,
  rightSlot,
}) => {
  const locale = useLocale();
  const enActive = activeLabelEn && activeLabelEn.trim().length > 0 ? activeLabelEn : activeLabel;
  const contextLabel = pick(locale, activeLabel, enActive);
  const enSub = subLabelEn && subLabelEn.trim().length > 0 ? subLabelEn : subLabel || '';
  const subContext = subLabel ? pick(locale, subLabel, enSub) : '';
  const backLabel = pick(locale, 'Назад', 'Back');
  const forwardLabel = pick(locale, 'Вперёд', 'Forward');
  const paletteLabel = pick(locale, 'Поиск и команды', 'Search and commands');
  const quickAddLabel = pick(locale, 'Быстрое действие', 'Quick action');

  return (
    <header className="d-titlebar" role="banner" data-desktop="titlebar">
      <a className="d-skip-link" href="#d-workspace">
        {pick(locale, 'К содержимому', 'Skip to content')}
      </a>
      <div className="d-titlebar-left">
        <span className="d-titlebar-logo">
          <DesktopIcon name="brand" size={20} />
        </span>
        <span className="d-titlebar-name">Health Engine</span>
        <span className="d-titlebar-sep" aria-hidden="true" />
        <button
          type="button"
          className="d-titlebar-btn"
          onClick={onBack}
          disabled={!canBack}
          aria-label={backLabel}
          title={`${backLabel} (Alt+←)`}
        >
          <DesktopIcon name="back" size={16} />
        </button>
        <button
          type="button"
          className="d-titlebar-btn"
          onClick={onForward}
          disabled={!canForward}
          aria-label={forwardLabel}
          title={`${forwardLabel} (Alt+→)`}
        >
          <DesktopIcon name="forward" size={16} />
        </button>
        <span className="d-titlebar-crumbs">
          {onCrumbSection ? (
            <button
              type="button"
              className="d-titlebar-crumb-btn d-titlebar-context"
              key={contextLabel}
              title={`${contextLabel} — ${pick(locale, 'к корню раздела', 'section root')}`}
              onClick={onCrumbSection}
            >
              {contextLabel}
            </button>
          ) : (
            <span className="d-titlebar-context" key={contextLabel} title={contextLabel}>
              {contextLabel}
            </span>
          )}
          {subContext ? (
            <>
              <span className="d-titlebar-crumb-sep" aria-hidden="true">
                ›
              </span>
              <span className="d-titlebar-crumb-sub" key={subContext} title={subContext}>
                {subContext}
              </span>
            </>
          ) : null}
        </span>
      </div>

      <button
        type="button"
        className="d-command-trigger"
        onClick={onOpenPalette}
        aria-label={paletteLabel}
        aria-keyshortcuts="Control+K"
      >
        <DesktopIcon name="search" size={16} />
        <span className="d-command-trigger-label">{paletteLabel}</span>
        <kbd className="d-command-trigger-kbd">Ctrl K</kbd>
      </button>

      <div className="d-titlebar-right">
        {rightSlot}
        <button
          type="button"
          className="d-titlebar-btn d-titlebar-add"
          onClick={onQuickAdd}
          aria-label={quickAddLabel}
          title={quickAddLabel}
        >
          <DesktopIcon name="plus" size={16} />
        </button>
        <span className="d-titlebar-wc" aria-hidden="true" />
      </div>
    </header>
  );
};
