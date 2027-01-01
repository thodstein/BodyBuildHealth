/**
 * DesktopScreenShell.tsx — desktop-хром внутренних экранов (W5-31…W5-34,
 * W5-40…W5-46): компактная панель раздела (назад к обзору, заголовок, слот
 * действий) и тело, в которое монтируется существующий экран без
 * переписывания его разметки и стилей. Тексты — RU/EN через
 * `useLocale()`/`pick()`; панель ~36px, тело занимает остаток высоты.
 */
import React from 'react';
import type { Locale } from '../../data/interactions-labels';
import { pick, useLocale } from '../../data/interactions-labels';
import type { WorkspaceRoute } from '../../core/desktop-workspace';

export interface DesktopScreenShellProps {
  section: string;
  titleRu: string;
  titleEn: string;
  eyebrowRu?: string;
  eyebrowEn?: string;
  onBackHub?: () => void;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

/** Общие props тонких обёрток экранов (`Desktop*Workspace`, `DesktopHealthHub`). */
export interface DesktopScreenWrapperProps {
  children: React.ReactNode;
  onBackHub?: () => void;
  actions?: React.ReactNode;
  /** Текущий подраздел маршрута вкладки (для desktop-раскладок: 2/3 панели). */
  subTab?: string;
  /** Переход внутри вкладки (workspace-навигация: меняет `subTab` маршрута). */
  onOpenRoute?: (route: WorkspaceRoute) => void;
}

function screenBarLabel(locale: Locale, titleRu: string, titleEn: string): string {
  return pick(locale, `${titleRu} — панель экрана`, `${titleEn} — screen bar`);
}

export const DesktopScreenShell: React.FC<DesktopScreenShellProps> = ({
  section,
  titleRu,
  titleEn,
  eyebrowRu,
  eyebrowEn,
  onBackHub,
  actions,
  children,
}) => {
  const locale = useLocale();
  const title = pick(locale, titleRu, titleEn);
  const eyebrow = pick(locale, eyebrowRu ?? '', eyebrowEn ?? '');

  return (
    <section className="d-screen-shell" data-desktop-shell={section} data-section={section}>
      <div className="d-screen-bar" role="toolbar" aria-label={screenBarLabel(locale, titleRu, titleEn)}>
        {onBackHub ? (
          <button type="button" className="d-btn d-btn-ghost d-screen-back" onClick={onBackHub}>
            ← {pick(locale, 'К обзору', 'Back to overview')}
          </button>
        ) : null}
        {eyebrow ? <span className="d-screen-bar-eyebrow">{eyebrow}</span> : null}
        <span className="d-screen-bar-title">{title}</span>
        {actions ? <span className="d-screen-bar-actions">{actions}</span> : null}
      </div>
      <div className="d-screen-shell-body">{children}</div>
    </section>
  );
};

export default DesktopScreenShell;
