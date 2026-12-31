/**
 * DesktopStart.tsx — вкладка «Старт» (Ctrl+T) Windows-оболочки
 * («Precision Glass Workspace», мастер-план §11.5.2): герой с командной
 * палитрой и новой вкладкой, «Продолжить» (до 6 открытых вкладок),
 * избранное, быстрые действия (точные маршруты workspace) и подсказки клавиш.
 * Лёгкий экран без тяжёлых данных.
 */

import React from 'react';
import type { WorkspaceRoute, WorkspaceSection } from '../../core/desktop-workspace';
import { sectionLabel } from '../../core/desktop-workspace';
import { pick, useLocale } from '../../data/interactions-labels';
import { DesktopEmptyState } from './DesktopEmptyState';
import { DesktopIcon, type DesktopIconName } from './DesktopIcons';
import { routeSubLabel } from './DesktopTabRail';

export interface DesktopStartProps {
  /** Открытые вкладки для блока «Продолжить» (показываются первые 6). */
  tabs: { id: string; title: string; subtitle?: string; section: string }[];
  favorites?: WorkspaceRoute[];
  onOpenTab?: (tabId: string) => void;
  onOpen: (route: WorkspaceRoute, opts?: { title?: string }) => void;
  onOpenPalette?: () => void;
  onNewTab?: () => void;
  locale?: 'ru' | 'en';
}

const SECTION_ICONS: Record<WorkspaceSection, DesktopIconName> = {
  home: 'home',
  training: 'training',
  nutrition: 'nutrition',
  labs: 'labs',
  risks: 'risks',
  pharma: 'pharma',
  support: 'support',
  profile: 'profile',
  notes: 'notes',
  calendar: 'calendar',
  journal: 'journal',
  coach: 'coach',
  articles: 'articles',
  marketplace: 'marketplace',
  health: 'health',
  start: 'brand',
};

function iconForSection(section: string): DesktopIconName {
  return SECTION_ICONS[section as WorkspaceSection] ?? 'circle';
}

interface DesktopQuickAction {
  id: string;
  icon: DesktopIconName;
  labelRu: string;
  labelEn: string;
  route: WorkspaceRoute;
  titleRu?: string;
  titleEn?: string;
  nutOpen?: string;
}

const QUICK_ACTIONS: readonly DesktopQuickAction[] = [
  {
    id: 'meal',
    icon: 'meal',
    labelRu: 'Приём пищи',
    labelEn: 'Add meal',
    route: { tab: 'nutrition', subTab: 'diary' },
    titleRu: 'Дневник питания',
    titleEn: 'Food diary',
    nutOpen: 'add',
  },
  {
    id: 'training',
    icon: 'training',
    labelRu: 'Тренировка',
    labelEn: 'Workout',
    route: { tab: 'training', subTab: 'runtime' },
  },
  {
    id: 'note',
    icon: 'notes',
    labelRu: 'Заметка',
    labelEn: 'Note',
    route: { tab: 'notes', subTab: null },
  },
  {
    id: 'labs',
    icon: 'labs',
    labelRu: 'Анализы',
    labelEn: 'Labs',
    route: { tab: 'labs', subTab: 'diary' },
  },
  {
    id: 'calendar',
    icon: 'calendar',
    labelRu: 'Календарь',
    labelEn: 'Calendar',
    route: { tab: 'calendar', subTab: null },
  },
  {
    id: 'coach',
    icon: 'coach',
    labelRu: 'AI-коуч',
    labelEn: 'AI Coach',
    route: { tab: 'coach', subTab: null },
  },
];

const TIPS: readonly { keys: string; ru: string; en: string }[] = [
  { keys: 'Ctrl+K', ru: 'Командная палитра', en: 'Command palette' },
  { keys: 'Ctrl+T', ru: 'Новая вкладка', en: 'New tab' },
  { keys: 'Ctrl+W', ru: 'Закрыть вкладку', en: 'Close tab' },
  { keys: 'Ctrl+Shift+T', ru: 'Вернуть вкладку', en: 'Reopen tab' },
  { keys: 'Ctrl+Tab', ru: 'Переключение вкладок', en: 'Switch tabs' },
  { keys: 'Ctrl+\\', ru: 'Сплит', en: 'Split view' },
  { keys: 'F1', ru: 'Все клавиши', en: 'All shortcuts' },
];

const MAX_RECENT_TABS = 6;

export const DesktopStart: React.FC<DesktopStartProps> = ({
  tabs,
  favorites,
  onOpenTab,
  onOpen,
  onOpenPalette,
  onNewTab,
  locale,
}) => {
  const globalLocale = useLocale();
  const loc = locale ?? globalLocale;
  const visibleTabs = tabs.slice(0, MAX_RECENT_TABS);
  const favoriteRoutes = favorites ?? [];

  const handleQuickAction = (action: DesktopQuickAction) => {
    if (action.nutOpen) {
      try {
        sessionStorage.setItem('he:nut-open', action.nutOpen);
      } catch {
        /* sessionStorage недоступен (приватный режим) */
      }
    }
    const route: WorkspaceRoute = { ...action.route };
    if (action.titleRu !== undefined && action.titleEn !== undefined) {
      onOpen(route, { title: pick(loc, action.titleRu, action.titleEn) });
    } else {
      onOpen(route);
    }
  };

  return (
    <div className="d-start" data-desktop="start">
      <header className="d-start-hero">
        <div className="d-start-hero-text">
          <div className="d-start-eyebrow">{pick(loc, 'СТАРТ', 'START')}</div>
          <h1 className="d-start-title">{pick(loc, 'С чего начнём?', 'Where do we start?')}</h1>
          <p className="d-start-sub">
            {pick(
              loc,
              'Продолжите открытую вкладку, откройте раздел или найдите команду в палитре.',
              'Resume an open tab, jump to a section, or find a command in the palette.',
            )}
          </p>
          <div className="d-start-hero-meta">
            <span className="d-chip">
              {pick(loc, 'Открытых вкладок: ', 'Open tabs: ')}
              {tabs.length}
            </span>
            {favoriteRoutes.length > 0 ? (
              <span className="d-chip">
                {pick(loc, 'В избранном: ', 'Favorites: ')}
                {favoriteRoutes.length}
              </span>
            ) : null}
          </div>
        </div>
        <div className="d-start-hero-actions">
          <button type="button" className="d-btn d-btn-primary" onClick={() => onOpenPalette?.()}>
            <DesktopIcon name="command" size={16} />
            <span>{pick(loc, 'Командная палитра · Ctrl K', 'Command palette · Ctrl K')}</span>
          </button>
          <button type="button" className="d-btn" onClick={() => onNewTab?.()}>
            <DesktopIcon name="plus" size={16} />
            <span>{pick(loc, 'Новая вкладка', 'New tab')}</span>
          </button>
        </div>
      </header>

      <div className="d-start-grid">
        <div className="d-start-col">
          <section className="d-start-section" data-start-section="continue">
            <h2 className="d-start-section-title">{pick(loc, 'Продолжить', 'Continue')}</h2>
            {visibleTabs.length > 0 ? (
              <div className="d-start-recent-list">
                {visibleTabs.map((tab) => (
                  <button key={tab.id} type="button" className="d-start-recent" onClick={() => onOpenTab?.(tab.id)}>
                    <span className="d-start-recent-icon" aria-hidden="true">
                      <DesktopIcon name={iconForSection(tab.section)} size={18} />
                    </span>
                    <span className="d-start-recent-text">
                      <span className="d-start-recent-title">{tab.title}</span>
                      {tab.subtitle ? <span className="d-start-recent-sub">{tab.subtitle}</span> : null}
                    </span>
                    <span className="d-start-recent-chev" aria-hidden="true">
                      <DesktopIcon name="chevronRight" size={16} />
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <DesktopEmptyState
                className="d-start-empty"
                title={pick(loc, 'Открытых вкладок пока нет', 'No open tabs yet')}
              />
            )}
          </section>

          {favoriteRoutes.length > 0 ? (
            <section className="d-start-section" data-start-section="favorites">
              <h2 className="d-start-section-title">{pick(loc, 'Избранное', 'Favorites')}</h2>
              <div className="d-start-favs">
                {favoriteRoutes.map((route) => {
                  const sub = routeSubLabel(route, loc);
                  return (
                    <button
                      key={`${route.tab}|${route.subTab ?? ''}`}
                      type="button"
                      className="d-start-fav"
                      onClick={() => onOpen({ ...route })}
                    >
                      <DesktopIcon name={iconForSection(route.tab)} size={16} />
                      <span className="d-start-fav-label">{sectionLabel(route.tab, loc)}</span>
                      {sub ? <span className="d-start-fav-sub">{sub}</span> : null}
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}
        </div>

        <div className="d-start-col">
          <section className="d-start-section" data-start-section="quick">
            <h2 className="d-start-section-title">{pick(loc, 'Быстрые действия', 'Quick actions')}</h2>
            <div className="d-start-quick">
              {QUICK_ACTIONS.map((action) => (
                <button
                  key={action.id}
                  type="button"
                  className="d-start-quick-btn"
                  data-action={action.id}
                  onClick={() => handleQuickAction(action)}
                >
                  <span className="d-start-quick-icon" aria-hidden="true">
                    <DesktopIcon name={action.icon} size={20} />
                  </span>
                  <span className="d-start-quick-label">{pick(loc, action.labelRu, action.labelEn)}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="d-start-section" data-start-section="tips">
            <h2 className="d-start-section-title">{pick(loc, 'Подсказки', 'Tips')}</h2>
            <ul className="d-start-tips">
              {TIPS.map((tip) => (
                <li key={tip.keys} className="d-start-tip">
                  <kbd className="d-start-tip-keys">{tip.keys}</kbd>
                  <span className="d-start-tip-label">{pick(loc, tip.ru, tip.en)}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
};
