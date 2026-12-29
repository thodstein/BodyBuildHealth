/**
 * DesktopChrome.tsx — Windows-only оболочка рабочего стола (Electron):
 * собственная строка заголовка с командным триггером, сгруппированная
 * навигация, командная палитра Ctrl+K, горячие клавиши и история переходов.
 *
 * Загружается лениво только при platform === 'desktop' (APK/iOS/web этот
 * чанк не получают). Все стили — в src/styles-desktop.css (html.app-desktop).
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocale, setLocale } from '../../data/interactions-labels';
import { desktopCheckUpdate, desktopInfoSync } from '../../core/desktop-bridge';
import {
  DESKTOP_COMMANDS,
  loadRecentDesktopCommands,
  rememberDesktopCommand,
  type DesktopCommandAction,
} from '../../core/desktop-command-palette';
import { matchDesktopShortcut } from '../../core/desktop-shortcuts';
import { toggleDesktopNav } from '../../core/desktop-shell';
import { toastStore } from '../../core/toast';
import { DesktopTitleBar } from './DesktopTitleBar';
import { DesktopSidebar, type DesktopNavGroup, type DesktopNavItem } from './DesktopSidebar';
import { DesktopCommandPalette } from './DesktopCommandPalette';
import { DesktopShortcutsDialog } from './DesktopShortcutsDialog';

export interface DesktopChromeProps {
  /** Текущая вкладка App (home | training | nutrition | labs | ...). */
  activeTab: string;
  /** Счётчики-бейджи для навигации (getNavBadges). */
  navBadges: Record<string, number | string | undefined>;
  /** Навигация по NAV-целям App (handleNavigate). */
  onNavigate: (screen: string) => void;
  onBack: () => void;
  onForward: () => void;
  canBack: boolean;
  canForward: boolean;
  /** Правые слоты строки заголовка: синк и переключатель языка. */
  rightSlot?: React.ReactNode;
}

const HUB_TARGETS = ['dashboard', 'training', 'nutrition', 'labs', 'risks', 'pharma', 'support'] as const;

const TAB_LABELS: Record<string, { ru: string; en: string }> = {
  home: { ru: 'Главная', en: 'Home' },
  training: { ru: 'Тренинг', en: 'Training' },
  nutrition: { ru: 'Питание', en: 'Nutrition' },
  labs: { ru: 'Анализы', en: 'Labs' },
  risks: { ru: 'Риски', en: 'Risks' },
  pharma: { ru: 'Фарма', en: 'Pharma' },
  support: { ru: 'БАДы', en: 'Stack' },
  profile: { ru: 'Профиль', en: 'Profile' },
  notes: { ru: 'Заметки', en: 'Notes' },
  calendar: { ru: 'Календарь', en: 'Calendar' },
  journal: { ru: 'Журнал', en: 'Journal' },
  coach: { ru: 'AI-коуч', en: 'AI Coach' },
  articles: { ru: 'Статьи', en: 'Articles' },
  marketplace: { ru: 'Магазин', en: 'Store' },
};

const THEME_STORAGE_KEY = 'he_app_theme';

function toggleDesktopTheme(): void {
  try {
    const current = window.localStorage.getItem(THEME_STORAGE_KEY) === 'light' ? 'light' : 'dark';
    const next = current === 'light' ? 'dark' : 'light';
    window.localStorage.setItem(THEME_STORAGE_KEY, next);
    document.documentElement.setAttribute('data-theme', next);
  } catch {
    /* тема — необязательный слой: без storage остаётся системная */
  }
}

export const DesktopChrome: React.FC<DesktopChromeProps> = ({
  activeTab,
  navBadges,
  onNavigate,
  onBack,
  onForward,
  canBack,
  canForward,
  rightSlot,
}) => {
  const locale = useLocale();
  const ru = locale !== 'en';
  const [paletteMode, setPaletteMode] = useState<'all' | 'quick' | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [recentIds, setRecentIds] = useState<string[]>(() => loadRecentDesktopCommands());

  const version = useMemo(() => {
    try {
      return desktopInfoSync()?.version || '';
    } catch {
      return '';
    }
  }, []);

  const groups = useMemo<DesktopNavGroup[]>(
    () => [
      {
        id: 'overview',
        title: 'Обзор',
        titleEn: 'Overview',
        items: [
          {
            tab: 'home',
            target: 'dashboard',
            label: 'Главная',
            labelEn: 'Home',
            icon: 'home',
            badge: navBadges.home,
            shortcut: 'Ctrl+1',
          },
        ],
      },
      {
        id: 'training',
        title: 'Тренировки',
        titleEn: 'Training',
        items: [
          {
            tab: 'training',
            target: 'training',
            label: 'Тренинг',
            labelEn: 'Training',
            icon: 'training',
            badge: navBadges.training,
            shortcut: 'Ctrl+2',
          },
          {
            tab: 'nutrition',
            target: 'nutrition',
            label: 'Питание',
            labelEn: 'Nutrition',
            icon: 'nutrition',
            badge: navBadges.nutrition,
            shortcut: 'Ctrl+3',
          },
        ],
      },
      {
        id: 'health',
        title: 'Здоровье',
        titleEn: 'Health',
        items: [
          {
            tab: 'labs',
            target: 'labs',
            label: 'Анализы',
            labelEn: 'Labs',
            icon: 'labs',
            badge: navBadges.labs,
            shortcut: 'Ctrl+4',
          },
          {
            tab: 'risks',
            target: 'risks',
            label: 'Риски',
            labelEn: 'Risks',
            icon: 'risks',
            badge: navBadges.risks,
            shortcut: 'Ctrl+5',
          },
          {
            tab: 'pharma',
            target: 'pharma',
            label: 'Фарма',
            labelEn: 'Pharma',
            icon: 'pharma',
            badge: navBadges.pharma,
            shortcut: 'Ctrl+6',
          },
          {
            tab: 'support',
            target: 'support',
            label: 'БАДы',
            labelEn: 'Stack',
            icon: 'support',
            badge: navBadges.support,
            shortcut: 'Ctrl+7',
          },
        ],
      },
      {
        id: 'personal',
        title: 'Личное',
        titleEn: 'Personal',
        items: [
          {
            tab: 'profile',
            target: 'profile',
            label: 'Профиль',
            labelEn: 'Profile',
            icon: 'profile',
            badge: navBadges.profile,
          },
          {
            tab: 'notes',
            target: 'notes',
            label: 'Заметки',
            labelEn: 'Notes',
            icon: 'notes',
            badge: navBadges.notes,
          },
          {
            tab: 'calendar',
            target: 'calendar',
            label: 'Календарь',
            labelEn: 'Calendar',
            icon: 'calendar',
            badge: navBadges.calendar,
          },
          {
            tab: 'journal',
            target: 'athlete-log',
            label: 'Журнал',
            labelEn: 'Journal',
            icon: 'journal',
            badge: navBadges.journal,
          },
          {
            tab: 'coach',
            target: 'coach',
            label: 'AI-коуч',
            labelEn: 'AI Coach',
            icon: 'coach',
            badge: navBadges.coach,
          },
        ],
      },
    ],
    [navBadges],
  );

  const footerItems = useMemo<DesktopNavItem[]>(
    () => [
      {
        tab: 'articles',
        target: 'articles',
        label: 'Статьи',
        labelEn: 'Articles',
        icon: 'articles',
        badge: navBadges.articles,
      },
      {
        tab: 'marketplace',
        target: 'marketplace',
        label: 'Магазин',
        labelEn: 'Store',
        icon: 'marketplace',
        badge: navBadges.marketplace,
      },
      {
        tab: 'settings',
        target: 'profile-settings',
        label: 'Настройки',
        labelEn: 'Settings',
        icon: 'settings',
      },
    ],
    [navBadges],
  );

  const activeLabelInfo = TAB_LABELS[activeTab] || { ru: activeTab, en: activeTab };
  const statusText = version ? `v${version} · ${ru ? 'локально' : 'local'}` : ru ? 'локально' : 'local';

  const quickCommands = useMemo(() => DESKTOP_COMMANDS.filter((c) => c.id.startsWith('action:')), []);

  const runCheckUpdate = useCallback(async (isRu: boolean) => {
    try {
      const status = await desktopCheckUpdate();
      if (!status) {
        toastStore.warning(isRu ? 'Не удалось проверить обновления' : 'Could not check for updates');
        return;
      }
      if (status.phase === 'up-to-date') {
        toastStore.success(isRu ? 'Обновлений нет — у вас последняя версия' : 'You are up to date');
      } else if (status.phase === 'error') {
        toastStore.error(status.error || (isRu ? 'Не удалось проверить обновления' : 'Could not check for updates'));
      } else if (status.latestVersion) {
        toastStore.info(
          isRu ? `Доступно обновление ${status.latestVersion}` : `Update ${status.latestVersion} is available`,
        );
      }
    } catch {
      toastStore.warning(isRu ? 'Не удалось проверить обновления' : 'Could not check for updates');
    }
  }, []);

  const handleAction = useCallback(
    (action: DesktopCommandAction) => {
      switch (action) {
        case 'toggle-sidebar':
          toggleDesktopNav();
          break;
        case 'toggle-theme':
          toggleDesktopTheme();
          break;
        case 'toggle-locale':
          setLocale(ru ? 'en' : 'ru');
          break;
        case 'open-shortcuts':
          setShortcutsOpen(true);
          break;
        case 'check-update':
          void runCheckUpdate(ru);
          break;
        default:
          break;
      }
    },
    [ru, runCheckUpdate],
  );

  const handleRemember = useCallback((id: string) => {
    setRecentIds(rememberDesktopCommand(id));
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const id = matchDesktopShortcut(event);
      if (!id) return;
      if (id === 'palette') {
        event.preventDefault();
        setShortcutsOpen(false);
        setPaletteMode((prev) => (prev ? null : 'all'));
        return;
      }
      if (id === 'shortcuts-help') {
        event.preventDefault();
        setPaletteMode(null);
        setShortcutsOpen((prev) => !prev);
        return;
      }
      if (id === 'settings') {
        event.preventDefault();
        onNavigate('profile-settings');
        return;
      }
      if (id === 'back') {
        event.preventDefault();
        if (canBack) onBack();
        return;
      }
      if (id === 'forward') {
        event.preventDefault();
        if (canForward) onForward();
        return;
      }
      if (id === 'toggle-sidebar') {
        // Ctrl+B обрабатывает нативное меню «Вид» (he:toggle-nav) — здесь не
        // дублируем, чтобы не переключать панель дважды.
        return;
      }
      if (id.startsWith('hub-')) {
        const idx = Number(id.slice(4));
        const target = HUB_TARGETS[idx - 1];
        if (target) {
          event.preventDefault();
          onNavigate(target);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [canBack, canForward, onBack, onForward, onNavigate]);

  return (
    <>
      <DesktopTitleBar
        activeLabel={activeLabelInfo.ru}
        activeLabelEn={activeLabelInfo.en}
        onOpenPalette={() => {
          setShortcutsOpen(false);
          setPaletteMode('all');
        }}
        onBack={onBack}
        onForward={onForward}
        canBack={canBack}
        canForward={canForward}
        onQuickAdd={() => {
          setShortcutsOpen(false);
          setPaletteMode('quick');
        }}
        rightSlot={rightSlot}
      />
      <DesktopSidebar
        groups={groups}
        footerItems={footerItems}
        activeTab={activeTab}
        onSelect={onNavigate}
        statusText={statusText}
      />
      <DesktopCommandPalette
        open={paletteMode !== null}
        onClose={() => setPaletteMode(null)}
        onNavigate={onNavigate}
        onAction={handleAction}
        recentIds={recentIds}
        onRemember={handleRemember}
        commands={paletteMode === 'quick' ? quickCommands : undefined}
        title={paletteMode === 'quick' ? (ru ? 'Быстрое действие' : 'Quick action') : undefined}
        placeholder={paletteMode === 'quick' ? (ru ? 'Что записать?' : 'What do you want to log?') : undefined}
      />
      <DesktopShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </>
  );
};

export default DesktopChrome;
