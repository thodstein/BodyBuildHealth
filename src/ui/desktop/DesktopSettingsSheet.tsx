/**
 * DesktopSettingsSheet.tsx — лист настроек Windows-оболочки (Precision Glass Workspace).
 *
 * Оверлей-шит с вертикальной навигацией категорий: «Внешний вид» (тема,
 * плотность, стекло, анимации через desktop-prefs), «Windows» (трей и
 * автозапуск), «Обновления», «Безопасность входа», «Данные» (переходы в
 * разделы профиля) и «О приложении» (версия, платформа, диагностика).
 *
 * Доступность: role=dialog + aria-modal, фокус-трап (Tab/Shift+Tab), возврат
 * фокуса на элемент-источник, Escape и клик по подложке закрывают лист,
 * блокировка прокрутки body; категории — tablist/tab/tabpanel с roving
 * tabindex и стрелками ↑/↓/←/→/Home/End.
 */

import React, { useEffect, useRef, useState } from 'react';
import { desktopInfoSync } from '../../core/desktop-bridge';
import {
  setDesktopPrefs,
  setDesktopThemeMode,
  setDesktopUiScale,
  useDesktopPrefs,
  type DesktopDensity,
  type DesktopGlass,
  type DesktopMotion,
  type DesktopTheme,
  type DesktopUiScale,
} from '../../core/desktop-prefs';
import { pick, setLocale, useLocale, type Locale } from '../../data/interactions-labels';
import { DesktopIcon, type DesktopIconName } from './DesktopIcons';
import { DesktopSecurityCard } from './DesktopSecurityCard';
import { DesktopUpdateCard } from './DesktopUpdateCard';
import { DesktopWindowsCard } from './DesktopWindowsCard';

export interface DesktopSettingsSheetProps {
  open: boolean;
  onClose: () => void;
  onOpenRoute: (route: { tab: string; subTab: string | null }, title?: string) => void;
  onOpenShortcuts?: () => void;
}

type SettingsCategory = 'appearance' | 'windows' | 'updates' | 'security' | 'data' | 'about';

interface SettingsSection {
  id: SettingsCategory;
  ru: string;
  en: string;
  icon: DesktopIconName;
}

const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  { id: 'appearance', ru: 'Внешний вид', en: 'Appearance', icon: 'theme' },
  { id: 'windows', ru: 'Windows', en: 'Windows', icon: 'sidebar' },
  { id: 'updates', ru: 'Обновления', en: 'Updates', icon: 'refresh' },
  { id: 'security', ru: 'Безопасность входа', en: 'Sign-in security', icon: 'support' },
  { id: 'data', ru: 'Данные', en: 'Data', icon: 'journal' },
  { id: 'about', ru: 'О приложении', en: 'About', icon: 'brand' },
];

const PANEL_ID = 'd-settings-panel';

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface SegOption<T extends string | number> {
  value: T;
  label: string;
}

interface SegRowProps<T extends string | number> {
  name: string;
  label: string;
  hint: string;
  groupLabel: string;
  options: readonly SegOption<T>[];
  value: T;
  onChange: (value: T) => void;
}

function SegRow<T extends string | number>({
  name,
  label,
  hint,
  groupLabel,
  options,
  value,
  onChange,
}: SegRowProps<T>) {
  return (
    <div className="d-settings-row" data-settings-row={name}>
      <div className="d-settings-row-label">
        <span>{label}</span>
        <small>{hint}</small>
      </div>
      <div className="d-settings-row-control">
        <div className="d-seg" role="group" aria-label={groupLabel} data-seg={name}>
          {options.map((option) => {
            const selected = option.value === value;
            return (
              <button
                key={option.value}
                type="button"
                className={`d-seg-btn${selected ? ' is-active' : ''}`}
                aria-pressed={selected}
                data-value={option.value}
                onClick={() => onChange(option.value)}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

type ThemeChoice = DesktopTheme | 'system';

const AppearanceSection: React.FC<{ locale: Locale; onOpenShortcuts?: () => void }> = ({ locale, onOpenShortcuts }) => {
  const prefs = useDesktopPrefs();
  const themeValue: ThemeChoice = prefs.themeMode === 'system' ? 'system' : prefs.theme;
  return (
    <div className="d-settings-section" data-settings-section="appearance">
      <SegRow<ThemeChoice>
        name="theme"
        label={pick(locale, 'Тема', 'Theme')}
        hint={pick(locale, 'Цветовая схема интерфейса', 'Interface color scheme')}
        groupLabel={pick(locale, 'Тема', 'Theme')}
        value={themeValue}
        onChange={(theme) => {
          if (theme === 'system') setDesktopThemeMode('system');
          else setDesktopPrefs({ theme });
        }}
        options={[
          { value: 'dark', label: pick(locale, 'Тёмная', 'Dark') },
          { value: 'light', label: pick(locale, 'Светлая', 'Light') },
          { value: 'amoled', label: 'AMOLED' },
          { value: 'system', label: pick(locale, 'Системная', 'System') },
        ]}
      />
      <SegRow<DesktopDensity>
        name="density"
        label={pick(locale, 'Плотность', 'Density')}
        hint={pick(locale, 'Размер отступов и высота строк', 'Spacing and row height')}
        groupLabel={pick(locale, 'Плотность', 'Density')}
        value={prefs.density}
        onChange={(density) => setDesktopPrefs({ density })}
        options={[
          { value: 'comfortable', label: pick(locale, 'Комфортная', 'Comfortable') },
          { value: 'compact', label: pick(locale, 'Компактная', 'Compact') },
        ]}
      />
      <SegRow<DesktopGlass>
        name="glass"
        label={pick(locale, 'Стекло', 'Glass')}
        hint={pick(
          locale,
          'Полупрозрачные панели; «Авто» отключает стекло при уменьшенной прозрачности Windows',
          'Translucent panels; “Auto” turns glass off when Windows reduces transparency',
        )}
        groupLabel={pick(locale, 'Стекло', 'Glass')}
        value={prefs.glass}
        onChange={(glass) => setDesktopPrefs({ glass })}
        options={[
          { value: 'on', label: pick(locale, 'Вкл', 'On') },
          { value: 'off', label: pick(locale, 'Выкл', 'Off') },
          { value: 'auto', label: pick(locale, 'Авто', 'Auto') },
        ]}
      />
      <SegRow<DesktopMotion>
        name="motion"
        label={pick(locale, 'Анимации', 'Motion')}
        hint={pick(
          locale,
          'Переходы и анимации; «Уменьшенные» отключают их принудительно',
          'Transitions and animations; “Reduced” turns them off',
        )}
        groupLabel={pick(locale, 'Анимации', 'Motion')}
        value={prefs.motion}
        onChange={(motion) => setDesktopPrefs({ motion })}
        options={[
          { value: 'full', label: pick(locale, 'Полные', 'Full') },
          { value: 'reduced', label: pick(locale, 'Уменьшенные', 'Reduced') },
        ]}
      />
      <SegRow<DesktopUiScale>
        name="uiScale"
        label={pick(locale, 'Масштаб интерфейса', 'Interface scale')}
        hint={pick(locale, 'Масштаб окна: 100, 110, 125 или 150%', 'Window zoom: 100, 110, 125 or 150%')}
        groupLabel={pick(locale, 'Масштаб интерфейса', 'Interface scale')}
        value={prefs.uiScale}
        onChange={(scale) => setDesktopUiScale(scale)}
        options={[
          { value: 100, label: '100%' },
          { value: 110, label: '110%' },
          { value: 125, label: '125%' },
          { value: 150, label: '150%' },
        ]}
      />
      <SegRow<Locale>
        name="language"
        label={pick(locale, 'Язык', 'Language')}
        hint={pick(locale, 'Язык интерфейса', 'Interface language')}
        groupLabel={pick(locale, 'Язык', 'Language')}
        value={locale}
        onChange={(next) => setLocale(next === 'en' ? 'en' : 'ru')}
        options={[
          { value: 'ru', label: 'Русский' },
          { value: 'en', label: 'English' },
        ]}
      />
      <div className="d-settings-row" data-settings-row="shortcuts">
        <div className="d-settings-row-label">
          <span>{pick(locale, 'Горячие клавиши', 'Keyboard shortcuts')}</span>
          <small>{pick(locale, 'Полная карта сочетаний клавиш (F1)', 'Full shortcut map (F1)')}</small>
        </div>
        <div className="d-settings-row-control">
          <button type="button" className="d-btn d-btn-ghost" onClick={() => onOpenShortcuts?.()}>
            <DesktopIcon name="keyboard" size={16} />
            {pick(locale, 'Горячие клавиши', 'Keyboard shortcuts')}
          </button>
        </div>
      </div>
    </div>
  );
};

function formatPlatform(platformRaw?: string, archRaw?: string): string {
  const platform = (platformRaw || '').trim();
  const arch = (archRaw || '').trim();
  const name =
    platform === 'win32' || platform === 'windows'
      ? 'Windows'
      : platform === 'darwin'
        ? 'macOS'
        : platform === 'linux'
          ? 'Linux'
          : platform;
  if (!name) return arch || '—';
  return arch ? `${name} · ${arch}` : name;
}

export const DesktopSettingsSheet: React.FC<DesktopSettingsSheetProps> = ({
  open,
  onClose,
  onOpenRoute,
  onOpenShortcuts,
}) => {
  const locale = useLocale();
  const [active, setActive] = useState<SettingsCategory>('appearance');
  const sheetRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const navRefs = useRef<Partial<Record<SettingsCategory, HTMLButtonElement | null>>>({});
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) {
      setActive('appearance');
      return;
    }
    setActive('appearance');
    const activeElement = typeof document !== 'undefined' ? document.activeElement : null;
    previousFocusRef.current =
      activeElement && typeof (activeElement as HTMLElement).focus === 'function'
        ? (activeElement as HTMLElement)
        : null;
    const body = document.body;
    const previousOverflow = body.style.overflow;
    body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      body.style.overflow = previousOverflow;
      const target = previousFocusRef.current;
      previousFocusRef.current = null;
      if (target && target.isConnected && typeof target.focus === 'function') {
        try {
          target.focus();
        } catch {
          /* возврат фокуса — необязательный слой */
        }
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const sheet = sheetRef.current;
      if (!sheet) return;
      const focusables = Array.from(sheet.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (element) => !element.hasAttribute('disabled') && element.tabIndex >= 0,
      );
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const current = document.activeElement as HTMLElement | null;
      if (event.shiftKey) {
        if (!current || current === first || !sheet.contains(current)) {
          event.preventDefault();
          last.focus();
        }
      } else if (!current || current === last || !sheet.contains(current)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const title = pick(locale, 'Настройки', 'Settings');
  const closeLabel = pick(locale, 'Закрыть', 'Close');
  const navLabel = pick(locale, 'Разделы настроек', 'Settings sections');

  const info = (() => {
    try {
      return desktopInfoSync();
    } catch {
      return null;
    }
  })();
  const version = (info?.version || '').trim() || '—';
  const platformText = formatPlatform(info?.platform, info?.arch);

  const openRoute = (subTab: string, routeTitle: string) => {
    onOpenRoute({ tab: 'profile', subTab }, routeTitle);
  };

  const handleNavKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const count = SETTINGS_SECTIONS.length;
    let nextIndex: number | null = null;
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') nextIndex = (index + 1) % count;
    else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') nextIndex = (index - 1 + count) % count;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = count - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const next = SETTINGS_SECTIONS[nextIndex];
    setActive(next.id);
    navRefs.current[next.id]?.focus();
  };

  const renderSection = () => {
    switch (active) {
      case 'appearance':
        return <AppearanceSection locale={locale} onOpenShortcuts={onOpenShortcuts} />;
      case 'windows':
        return (
          <div className="d-settings-section" data-settings-section="windows">
            <DesktopWindowsCard />
          </div>
        );
      case 'updates':
        return (
          <div className="d-settings-section" data-settings-section="updates">
            <DesktopUpdateCard />
          </div>
        );
      case 'security':
        return (
          <div className="d-settings-section" data-settings-section="security">
            <DesktopSecurityCard />
          </div>
        );
      case 'data':
        return (
          <div className="d-settings-section" data-settings-section="data">
            <div className="d-settings-row" data-settings-row="data-export">
              <div className="d-settings-row-label">
                <span>{pick(locale, 'Резервная копия', 'Backup')}</span>
                <small>
                  {pick(
                    locale,
                    'Профиль или все данные приложения — в файл и обратно',
                    'Profile or all app data — to file and back',
                  )}
                </small>
              </div>
              <div className="d-settings-row-control">
                <button
                  type="button"
                  className="d-btn"
                  onClick={() =>
                    openRoute('settings-export', pick(locale, 'Экспорт и резервная копия', 'Export and backup'))
                  }
                >
                  {pick(locale, 'Экспорт и резервная копия', 'Export and backup')}
                </button>
              </div>
            </div>
            <div className="d-settings-row" data-settings-row="data-notifications">
              <div className="d-settings-row-label">
                <span>{pick(locale, 'Уведомления', 'Notifications')}</span>
                <small>
                  {pick(
                    locale,
                    'Напоминания о взвешивании, еде, тренировках, заметках и задачах',
                    'Reminders for weigh-ins, meals, workouts, notes and tasks',
                  )}
                </small>
              </div>
              <div className="d-settings-row-control">
                <button
                  type="button"
                  className="d-btn"
                  onClick={() =>
                    openRoute('notifications', pick(locale, 'Уведомления и напоминания', 'Notifications and reminders'))
                  }
                >
                  {pick(locale, 'Уведомления и напоминания', 'Notifications and reminders')}
                </button>
              </div>
            </div>
            <div className="d-settings-row" data-settings-row="data-reset">
              <div className="d-settings-row-label">
                <span>{pick(locale, 'Сброс', 'Reset')}</span>
                <small>
                  {pick(
                    locale,
                    'Очистить кэши, дневники или весь профиль',
                    'Clear caches, diaries or the whole profile',
                  )}
                </small>
              </div>
              <div className="d-settings-row-control">
                <button
                  type="button"
                  className="d-btn d-btn-danger"
                  onClick={() => openRoute('settings-reset', pick(locale, 'Сброс данных', 'Reset data'))}
                >
                  {pick(locale, 'Сброс данных', 'Reset data')}
                </button>
              </div>
            </div>
            <p className="d-settings-note">
              {pick(
                locale,
                'Приложение работает по принципу local-first: тренировки, питание, анализы и настройки хранятся локально на этом компьютере. Резервная копия, экспорт и сброс — в разделе «Профиль → Настройки».',
                'The app is local-first: training, nutrition, labs and settings are stored locally on this computer. Backup, export and reset live in “Profile → Settings”.',
              )}
            </p>
          </div>
        );
      case 'about':
        return (
          <div className="d-settings-section" data-settings-section="about">
            <div className="d-settings-row" data-settings-row="about-app">
              <div className="d-settings-row-label">
                <span>{pick(locale, 'Приложение', 'Application')}</span>
              </div>
              <div className="d-settings-row-control">
                <span data-setting-value="app-name">Health Engine</span>
              </div>
            </div>
            <div className="d-settings-row" data-settings-row="about-version">
              <div className="d-settings-row-label">
                <span>{pick(locale, 'Версия', 'Version')}</span>
              </div>
              <div className="d-settings-row-control">
                <span data-setting-value="version">{version}</span>
              </div>
            </div>
            <div className="d-settings-row" data-settings-row="about-platform">
              <div className="d-settings-row-label">
                <span>{pick(locale, 'Платформа', 'Platform')}</span>
              </div>
              <div className="d-settings-row-control">
                <span data-setting-value="platform">{platformText}</span>
              </div>
            </div>
            <div className="d-settings-row" data-settings-row="about-diagnostics">
              <div className="d-settings-row-label">
                <span>{pick(locale, 'Диагностика', 'Diagnostics')}</span>
                <small>{pick(locale, 'Открыть системные настройки профиля', 'Open system profile settings')}</small>
              </div>
              <div className="d-settings-row-control">
                <button
                  type="button"
                  className="d-btn"
                  onClick={() =>
                    openRoute('settings-system', pick(locale, 'Диагностика обновлений', 'Update diagnostics'))
                  }
                >
                  {pick(locale, 'Диагностика обновлений', 'Update diagnostics')}
                </button>
              </div>
            </div>
            <div className="d-settings-row" data-settings-row="about-export">
              <div className="d-settings-row-label">
                <span>{pick(locale, 'Файл настроек', 'Settings file')}</span>
                <small>
                  {pick(
                    locale,
                    'Профиль или все данные приложения — в файл и обратно',
                    'Profile or all app data — to file and back',
                  )}
                </small>
              </div>
              <div className="d-settings-row-control">
                <button
                  type="button"
                  className="d-btn"
                  onClick={() => openRoute('settings-export', pick(locale, 'Экспорт настроек', 'Export settings'))}
                >
                  {pick(locale, 'Экспорт настроек', 'Export settings')}
                </button>
              </div>
            </div>
            <p className="d-settings-note">
              {pick(
                locale,
                'Health Engine — инструмент для личного учёта тренировок, питания и здоровья. Не является медицинским изделием, не ставит диагноз и не заменяет консультацию врача.',
                'Health Engine is a personal tool for tracking training, nutrition and health. It is not a medical device, does not diagnose and does not replace a doctor’s advice.',
              )}
            </p>
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <div
      className="d-drawer-overlay d-settings-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={sheetRef}
        className="d-sheet d-settings-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="d-settings-title"
      >
        <div className="d-sheet-head">
          <div>
            <span className="d-home-eyebrow">WINDOWS</span>
            <h2 id="d-settings-title">{title}</h2>
          </div>
          <button ref={closeRef} type="button" className="d-sheet-close" aria-label={closeLabel} onClick={onClose}>
            <DesktopIcon name="close" size={18} />
          </button>
        </div>

        <div className="d-sheet-nav" role="tablist" aria-orientation="vertical" aria-label={navLabel}>
          {SETTINGS_SECTIONS.map((section, index) => {
            const selected = section.id === active;
            return (
              <button
                key={section.id}
                id={`d-settings-tab-${section.id}`}
                ref={(element) => {
                  navRefs.current[section.id] = element;
                }}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={PANEL_ID}
                tabIndex={selected ? 0 : -1}
                className={`d-sheet-nav-item${selected ? ' is-active' : ''}`}
                onClick={() => setActive(section.id)}
                onKeyDown={(event) => handleNavKeyDown(event, index)}
              >
                <DesktopIcon name={section.icon} size={16} />
                <span>{pick(locale, section.ru, section.en)}</span>
              </button>
            );
          })}
        </div>

        <div id={PANEL_ID} className="d-sheet-body" role="tabpanel" aria-labelledby={`d-settings-tab-${active}`}>
          {renderSection()}
        </div>
      </div>
    </div>
  );
};

export default DesktopSettingsSheet;
