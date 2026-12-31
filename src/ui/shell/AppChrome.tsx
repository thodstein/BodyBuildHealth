/**
 * AppChrome.tsx — оболочка web/TG/APK (НЕ Windows-десктоп, у него свой
 * DesktopChrome): стеклянный ContextBar поверх экранов, нижний док из 5 слотов
 * (Сегодня · Тренировка · «＋» · Здоровье · Питание) и левый стеклянный Rail
 * для desktop-web ≥ 1180px. Всё строится из единого реестра `nav-registry.ts`.
 *
 * Тяжёлый индекс Command Palette (`nav-palette.ts` + каталог упражнений) живёт
 * в отдельном ленивом чанке `AppPalette.tsx` — стартовый бандл его не тянет.
 * Локаль читается внутри компонентов (`useLocale`), чтобы переключение языка
 * не перерисовывало всё дерево App.
 */
import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { AppBar } from '../kit/AppBar';
import { Icon } from '../kit/Icon';
import { QuickSheet, type QuickSheetItem } from '../kit/QuickSheet';
import { pick, useLocale } from '../../data/interactions-labels';
import {
  DOCK_SLOTS,
  HEALTH_SEGMENTS,
  PRIMARY_DESTINATIONS,
  QUICK_ACTIONS,
  QUICK_SHEET_LINKS,
  SECONDARY_DESTINATIONS,
  destinationForTab,
  dockBadge,
  findDestination,
  pickLabel,
  secondaryForTab,
  tabCrumbs,
  tabOverline,
  tabTitle,
  type LegacyTabId,
  type QuickActionId,
  type RegistryTabId,
} from '../nav-registry';
import type { PaletteAction } from '../nav-palette';

/** Ленивый чанк палитры (индекс + каталог упражнений). */
const createLazyAppPalette = () => React.lazy(() => import('./AppPalette'));

/** Прогреть чанк палитры (по наведению/тапу/фокусу на кнопке «Поиск»). */
export function prefetchAppPalette(): void {
  try {
    void import('./AppPalette').catch(() => {
      /* предзагрузка — необязательная оптимизация */
    });
  } catch {
    /* ignore */
  }
}

/**
 * Предохранитель ленивой палитры: сбой загрузки чанка (обрыв сети/битый кэш)
 * не должен ронять дерево App — закрываем палитру и пересоздаём lazy для
 * следующего открытия (повторная попытка import()).
 */
class PaletteBoundary extends React.Component<{ children: React.ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  componentDidCatch(): void {
    try {
      this.props.onError();
    } catch {
      /* ignore */
    }
  }
  render(): React.ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}

/** Заглушка на время загрузки чанка палитры: стеклянный шит со статусом. */
const PaletteLoading: React.FC<{ label: string; onClose?: () => void }> = ({ label, onClose }) => {
  useEffect(() => {
    if (!onClose) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div
      className="lx-sheet-backdrop lx-palette-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="lx-sheet lx-palette">
        <div className="lx-palette__empty" role="status" aria-live="polite">
          {label}
        </div>
      </div>
    </div>
  );
};

export interface AppContextBarProps {
  tab: RegistryTabId;
  navBadges: Record<string, string>;
  /** Назад: для вкладок-инструментов и сегментов хаба «Здоровье». */
  onBack?: () => void;
  onOpenPalette: () => void;
  onAvatar: () => void;
  /** Синк/язык/прочее справа (пробрасываются из App). */
  actions?: React.ReactNode;
}

/** ContextBar (AppBar) с локализацией, крошками хаба и сворачиванием при скролле. */
export const AppContextBar: React.FC<AppContextBarProps> = ({
  tab,
  navBadges,
  onBack,
  onOpenPalette,
  onAvatar,
  actions,
}) => {
  const locale = useLocale();
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    setCompact(false);
  }, [tab]);
  useEffect(() => {
    const onScroll = (e: Event) => {
      const target = e.target as HTMLElement | Document | null;
      let top = 0;
      if (target && target !== (document as unknown as EventTarget)) {
        const el = target as HTMLElement;
        if (typeof el.scrollTop === 'number') top = el.scrollTop;
      } else if (typeof window !== 'undefined') {
        top = window.scrollY || 0;
      }
      setCompact((prev) => {
        const next = top > 64;
        return prev === next ? prev : next;
      });
    };
    document.addEventListener('scroll', onScroll, true);
    return () => document.removeEventListener('scroll', onScroll, true);
  }, []);
  const crumbs = tabCrumbs(tab, locale).map((label) => ({ label }));
  const overline = tabOverline(tab, locale);
  const profileBadge = navBadges.profile ?? '';
  const profileLabel = pick(locale, 'Профиль', 'Profile');
  return (
    <AppBar
      className="lx-bar--shell"
      title={tabTitle(tab, locale)}
      overline={crumbs.length === 0 ? overline : undefined}
      crumbs={crumbs.length > 0 ? crumbs : undefined}
      onBack={onBack}
      backLabel={pick(locale, 'Назад', 'Back')}
      actions={actions}
      onSearch={onOpenPalette}
      onSearchPrefetch={prefetchAppPalette}
      searchLabel={pick(locale, 'Поиск', 'Search')}
      onAvatar={onAvatar}
      avatarLabel={profileBadge ? `${profileLabel} (${profileBadge})` : profileLabel}
      avatarBadge={profileBadge}
      avatarTab="profile"
      compact={compact}
    />
  );
};

export interface AppDockProps {
  tab: RegistryTabId;
  navBadges: Record<string, string>;
  quickOpen: boolean;
  onNavigate: (tab: RegistryTabId) => void;
  onOpenQuick: () => void;
  onPrefetch?: (tab: string) => void;
}

/** Нижний док (mobile / APK / desktop-web < 1180): 4 пункта + центральная «＋». */
export const AppDock: React.FC<AppDockProps> = ({ tab, navBadges, quickOpen, onNavigate, onOpenQuick, onPrefetch }) => {
  const locale = useLocale();
  const navLabel = pick(locale, 'Основная навигация', 'Primary navigation');
  const plusLabel = pick(locale, 'Быстрые действия', 'Quick actions');
  const activeId = destinationForTab(tab)?.id ?? null;
  return (
    <nav className="lx-rail lx-rail--dock" aria-label={navLabel} data-lx-nav="dock">
      {DOCK_SLOTS.map((slot) => {
        if (slot === 'plus') {
          return (
            <button
              key="plus"
              type="button"
              className="lx-dock__plus"
              data-lx-plus
              aria-label={plusLabel}
              aria-haspopup="dialog"
              aria-expanded={quickOpen}
              onClick={onOpenQuick}
            >
              <Icon name="plus" size={26} />
            </button>
          );
        }
        const item = findDestination(slot);
        if (!item) return null;
        const active = activeId === item.id;
        const label = pickLabel(item.label, locale);
        const badge = dockBadge(navBadges, item);
        return (
          <button
            key={item.id}
            type="button"
            className={'lx-dock__item' + (active ? ' is-active' : '')}
            data-tab={item.tab}
            data-badge={dockBadge(navBadges, item)}
            aria-label={badge ? `${label} (${badge})` : label}
            aria-current={active ? 'page' : undefined}
            onClick={() => onNavigate(item.tab)}
            onMouseEnter={() => onPrefetch?.(item.tab)}
            onTouchStart={() => onPrefetch?.(item.tab)}
            onFocus={() => onPrefetch?.(item.tab)}
          >
            <span className="lx-dock__icon" aria-hidden="true">
              <Icon name={item.icon} size={22} />
            </span>
            <span className="lx-dock__label">{label}</span>
            {badge ? (
              <span className="lx-dock__badge" aria-hidden="true">
                {badge}
              </span>
            ) : null}
          </button>
        );
      })}
    </nav>
  );
};

export interface AppSideRailProps {
  tab: RegistryTabId;
  navBadges: Record<string, string>;
  onNavigate: (tab: RegistryTabId) => void;
  onPrefetch?: (tab: string) => void;
}

/** Левый Rail для desktop-web ≥ 1180px: primary, вторичные, Профиль внизу. */
export const AppSideRail: React.FC<AppSideRailProps> = ({ tab, navBadges, onNavigate, onPrefetch }) => {
  const locale = useLocale();
  const navLabel = pick(locale, 'Основная навигация', 'Primary navigation');
  const activeId = destinationForTab(tab)?.id ?? null;
  const personal = SECONDARY_DESTINATIONS.filter((s) => s.group === 'personal' && s.tab !== 'profile');
  const content = SECONDARY_DESTINATIONS.filter((s) => s.group === 'content');
  const profile = secondaryForTab('profile');
  const renderPrimary = (item: (typeof PRIMARY_DESTINATIONS)[number]) => {
    const active = activeId === item.id;
    const label = pickLabel(item.title, locale);
    const badge = dockBadge(navBadges, item);
    return (
      <button
        key={item.id}
        type="button"
        className={'lx-rail__item lx-rail__item--side' + (active ? ' is-active' : '')}
        data-tab={item.tab}
        data-badge={dockBadge(navBadges, item)}
        aria-label={badge ? `${label} (${badge})` : label}
        aria-current={active ? 'page' : undefined}
        onClick={() => onNavigate(item.tab)}
        onMouseEnter={() => onPrefetch?.(item.tab)}
        onFocus={() => onPrefetch?.(item.tab)}
      >
        <Icon name={item.icon} size={18} />
        <span className="lx-rail__item-label">{label}</span>
        {badge ? (
          <span className="lx-rail__badge" aria-hidden="true">
            {badge}
          </span>
        ) : null}
      </button>
    );
  };
  const renderSecondary = (item: (typeof SECONDARY_DESTINATIONS)[number]) => {
    const active = tab === item.tab;
    const label = pickLabel(item.label, locale);
    const badge = navBadges[item.tab] ?? '';
    return (
      <button
        key={item.id}
        type="button"
        className={'lx-rail__item lx-rail__item--side' + (active ? ' is-active' : '')}
        data-tab={item.tab}
        data-badge={navBadges[item.tab] ?? ''}
        aria-label={badge ? `${label} (${badge})` : label}
        aria-current={active ? 'page' : undefined}
        onClick={() => onNavigate(item.tab)}
        onMouseEnter={() => onPrefetch?.(item.tab)}
        onFocus={() => onPrefetch?.(item.tab)}
      >
        <Icon name={item.icon} size={18} />
        <span className="lx-rail__item-label">{label}</span>
      </button>
    );
  };
  const profileLabel = profile ? pickLabel(profile.label, locale) : '';
  const profileBadge = navBadges.profile ?? '';
  return (
    <nav className="lx-rail lx-rail--side" aria-label={navLabel} data-lx-nav="rail">
      <div className="lx-rail__brand">
        <span className="lx-overline lx-rail__brand-overline">{pick(locale, 'Дневник атлета', 'Athlete ledger')}</span>
        <span className="lx-rail__brand-title">BodyBuildHealth</span>
      </div>
      <div className="lx-rail__group" role="group" aria-label={pick(locale, 'Разделы', 'Sections')}>
        {PRIMARY_DESTINATIONS.map(renderPrimary)}
      </div>
      <div className="lx-rail__group" role="group" aria-label={pick(locale, 'Личное', 'Personal')}>
        <span className="lx-rail__group-title">{pick(locale, 'Личное', 'Personal')}</span>
        {personal.map(renderSecondary)}
      </div>
      <div className="lx-rail__group" role="group" aria-label={pick(locale, 'Материалы', 'Library')}>
        <span className="lx-rail__group-title">{pick(locale, 'Материалы', 'Library')}</span>
        {content.map(renderSecondary)}
      </div>
      <div
        className="lx-rail__group lx-rail__group--health"
        role="group"
        aria-label={pick(locale, 'Здоровье', 'Health')}
      >
        <span className="lx-rail__group-title">{pick(locale, 'Здоровье', 'Health')}</span>
        {HEALTH_SEGMENTS.map((seg) => {
          const active = tab === seg.tab;
          const label = pickLabel(seg.label, locale);
          const badge = navBadges[seg.tab] ?? '';
          return (
            <button
              key={seg.id}
              type="button"
              className={'lx-rail__item lx-rail__item--side lx-rail__item--seg' + (active ? ' is-active' : '')}
              data-tab={seg.tab}
              data-badge={navBadges[seg.tab] ?? ''}
              aria-label={badge ? `${label} (${badge})` : label}
              aria-current={active ? 'page' : undefined}
              onClick={() => onNavigate(seg.tab)}
              onMouseEnter={() => onPrefetch?.(seg.tab)}
              onFocus={() => onPrefetch?.(seg.tab)}
            >
              <Icon name={seg.icon} size={18} />
              <span className="lx-rail__item-label">{label}</span>
              {badge ? (
                <span className="lx-rail__badge" aria-hidden="true">
                  {badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      <div className="lx-rail__foot">
        {profile && (
          <button
            type="button"
            className={'lx-rail__profile' + (tab === 'profile' ? ' is-active' : '')}
            data-tab="profile"
            data-badge={navBadges.profile ?? ''}
            aria-label={profileBadge ? `${profileLabel} (${profileBadge})` : profileLabel}
            aria-current={tab === 'profile' ? 'page' : undefined}
            onClick={() => onNavigate('profile')}
            onMouseEnter={() => onPrefetch?.('profile')}
            onFocus={() => onPrefetch?.('profile')}
          >
            <span className="lx-rail__avatar" aria-hidden="true">
              <Icon name="user" size={18} />
            </span>
            <span className="lx-rail__profile-name">{profileLabel}</span>
            {navBadges.profile ? (
              <span className="lx-rail__badge" aria-hidden="true">
                {navBadges.profile}
              </span>
            ) : null}
          </button>
        )}
      </div>
    </nav>
  );
};

export interface AppOverlaysProps {
  paletteOpen: boolean;
  onClosePalette: () => void;
  quickOpen: boolean;
  onCloseQuick: () => void;
  onPaletteAction: (action: PaletteAction) => void;
  onQuickAction: (quick: QuickActionId) => void;
  onSecondaryTab: (tab: LegacyTabId) => void;
}

/**
 * Оверлеи оболочки: Quick Sheet («＋») и ленивая Command Palette (⌘K/Ctrl+K/«/»).
 * Палитра монтируется при первом открытии (её индекс — отдельный чанк).
 */
export const AppOverlays: React.FC<AppOverlaysProps> = ({
  paletteOpen,
  onClosePalette,
  quickOpen,
  onCloseQuick,
  onPaletteAction,
  onQuickAction,
  onSecondaryTab,
}) => {
  const locale = useLocale();
  const [paletteMounted, setPaletteMounted] = useState(false);
  const [PaletteComponent, setPaletteComponent] = useState(() => createLazyAppPalette());
  const [paletteGen, setPaletteGen] = useState(0);
  useEffect(() => {
    if (paletteOpen) setPaletteMounted(true);
  }, [paletteOpen]);
  const quickActions: QuickSheetItem[] = useMemo(
    () =>
      QUICK_ACTIONS.map((a) => ({
        id: a.id,
        icon: a.icon,
        label: pickLabel(a.label, locale),
        hint: pickLabel(a.hint, locale),
        onSelect: () => onQuickAction(a.id),
      })),
    [locale, onQuickAction],
  );
  const quickLinks: QuickSheetItem[] = useMemo(
    () =>
      QUICK_SHEET_LINKS.flatMap((tab) => {
        const def = secondaryForTab(tab);
        if (!def) return [];
        return [
          {
            id: tab,
            icon: def.icon,
            label: pickLabel(def.title, locale),
            onSelect: () => onSecondaryTab(tab),
          },
        ];
      }),
    [locale, onSecondaryTab],
  );
  return (
    <>
      <QuickSheet
        open={quickOpen}
        onClose={onCloseQuick}
        title={pick(locale, 'Быстрое действие', 'Quick action')}
        actionsTitle={pick(locale, 'Записать', 'Log')}
        linksTitle={pick(locale, 'Перейти', 'Go to')}
        actions={quickActions}
        links={quickLinks}
        closeLabel={pick(locale, 'Закрыть', 'Close')}
        testId="app-quick-sheet"
      />
      {paletteMounted && paletteOpen && (
        <PaletteBoundary
          key={paletteGen}
          onError={() => {
            // Сбой загрузки чанка: закрываем и готовим новую попытку на следующее открытие.
            setPaletteComponent(createLazyAppPalette());
            setPaletteGen((n) => n + 1);
            onClosePalette();
          }}
        >
          <Suspense
            fallback={
              <PaletteLoading label={pick(locale, 'Загрузка поиска…', 'Loading search…')} onClose={onClosePalette} />
            }
          >
            <PaletteComponent open={paletteOpen} onClose={onClosePalette} onPaletteAction={onPaletteAction} />
          </Suspense>
        </PaletteBoundary>
      )}
    </>
  );
};
