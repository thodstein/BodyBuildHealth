/**
 * DesktopTabPreview.tsx — карточка-превью вкладки при наведении/фокусе
 * (план Bioforge Atlas 3.0 §6.4): заголовок, маршрут и бейджи
 * «закреплена» / «предпросмотр» / «не сохранено». Позиционируется инлайном
 * (left/top) из родителя через `style`.
 */

import React from 'react';
import { pick, useLocale } from '../../data/interactions-labels';
import { isWorkspaceSection, sectionLabel } from '../../core/desktop-workspace';

export interface DesktopTabPreviewTab {
  id: string;
  title: string;
  subtitle?: string;
  section?: string;
  pinned?: boolean;
  preview?: boolean;
  dirty?: boolean;
}

export interface DesktopTabPreviewProps {
  tab: DesktopTabPreviewTab;
  className?: string;
  style?: React.CSSProperties;
}

export const DesktopTabPreview: React.FC<DesktopTabPreviewProps> = ({ tab, className, style }) => {
  const locale = useLocale();
  const sectionRaw = tab.section;
  const sectionText = sectionRaw
    ? isWorkspaceSection(sectionRaw)
      ? sectionLabel(sectionRaw, locale === 'en' ? 'en' : 'ru')
      : sectionRaw
    : '';
  const title = tab.title || sectionText;
  const subParts = [sectionText, tab.subtitle?.trim() || ''].filter(
    (part, index, all) => Boolean(part) && all.indexOf(part) === index,
  );
  const badges: Array<{ id: string; label: string }> = [];
  if (tab.pinned) badges.push({ id: 'pinned', label: pick(locale, 'Закреплена', 'Pinned') });
  if (tab.preview) badges.push({ id: 'preview', label: pick(locale, 'Предпросмотр', 'Preview') });
  if (tab.dirty) badges.push({ id: 'dirty', label: pick(locale, 'Не сохранено', 'Unsaved') });

  return (
    <div
      className={className ? `d-tab-preview ${className}` : 'd-tab-preview'}
      role="tooltip"
      data-tab-id={tab.id}
      style={style}
    >
      <div className="d-tab-preview-title">{title}</div>
      <div className="d-tab-preview-sub">{subParts.join(' · ')}</div>
      <div className="d-tab-preview-meta">
        {badges.map((badge) => (
          <span key={badge.id} className="d-tab-preview-badge" data-badge={badge.id}>
            {badge.label}
          </span>
        ))}
      </div>
    </div>
  );
};

export default DesktopTabPreview;
