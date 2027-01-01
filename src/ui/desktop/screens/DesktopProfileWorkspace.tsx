/**
 * DesktopProfileWorkspace.tsx — двухколоночный desktop-адаптер экрана «Профиль»
 * (W5-46): rail разделов (Пользователь / Дневники / Отчёты / Настройки) +
 * контент существующих lazy-вкладок профиля. Внизу rail — быстрые переходы на
 * самостоятельные экраны (Календарь, Заметки, Журнал, AI-коуч) и переключатель
 * «Классический вид» с legacy-экраном из `children`.
 *
 * Deep-link `subTab` повторяет маппинг ProfileScreen_v2: `user`, `diaries` и
 * виды дневников (`sleep`/`bp`/`weight`/…), `reports`/`custom-report`/`archive`,
 * `settings`/`notifications`/`settings-<section>`; `settings-apk` на desktop
 * открывает «4.4 Windows · система» (`windows`). Пустой или неизвестный
 * `subTab` открывает «Пользователь».
 */
import React, { Suspense, lazy, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { WorkspaceRoute } from '../../../core/desktop-workspace';
import { pick, useLocale, type Locale } from '../../../data/interactions-labels';
import { DesktopIcon, type DesktopIconName } from '../DesktopIcons';
import { DesktopScreenShell, type DesktopScreenWrapperProps } from '../DesktopScreenShell';
import { ProfileErrorBoundary } from '../../screens/ProfileScreen_v2/ProfileScreen_v2';
import './DesktopProfileWorkspace.css';

export type DesktopProfileWorkspaceProps = DesktopScreenWrapperProps;

type ProfileSectionId = 'user' | 'diaries' | 'reports' | 'settings';

type ProfileDiaryView = 'diary' | 'sleep' | 'bp' | 'weight' | 'measurements' | 'injection' | 'cardio' | 'health';

const PROFILE_DIARY_VIEWS: readonly ProfileDiaryView[] = [
  'diary',
  'sleep',
  'bp',
  'weight',
  'measurements',
  'injection',
  'cardio',
  'health',
];

type ReportsInitialView = 'comprehensive' | 'blocks' | 'archive';

interface ProfileSectionMeta {
  id: ProfileSectionId;
  icon: DesktopIconName;
  ru: string;
  en: string;
}

const PROFILE_SECTIONS: readonly ProfileSectionMeta[] = [
  { id: 'user', icon: 'profile', ru: 'Пользователь', en: 'User' },
  { id: 'diaries', icon: 'notes', ru: 'Дневники', en: 'Diaries' },
  { id: 'reports', icon: 'reports', ru: 'Отчёты', en: 'Reports' },
  { id: 'settings', icon: 'settings', ru: 'Настройки', en: 'Settings' },
];

interface ProfileQuickLink {
  id: 'calendar' | 'notes' | 'journal' | 'coach';
  icon: DesktopIconName;
  ru: string;
  en: string;
}

const PROFILE_QUICK_LINKS: readonly ProfileQuickLink[] = [
  { id: 'calendar', icon: 'calendar', ru: 'Календарь', en: 'Calendar' },
  { id: 'notes', icon: 'notes', ru: 'Заметки', en: 'Notes' },
  { id: 'journal', icon: 'journal', ru: 'Журнал', en: 'Journal' },
  { id: 'coach', icon: 'coach', ru: 'AI-коуч', en: 'AI Coach' },
];

interface ProfileSelection {
  section: ProfileSectionId;
  diaryView?: ProfileDiaryView;
  reportsView?: ReportsInitialView;
  settingsSection?: string;
  /** Приращение при каждом внешнем/явном переходе — пересоздаёт вкладку. */
  seq: number;
}

function isProfileDiaryView(value: string): value is ProfileDiaryView {
  return (PROFILE_DIARY_VIEWS as readonly string[]).includes(value);
}

/**
 * Маппинг `subTab` → раздел/подраздел (как в ProfileScreen_v2). Пустое или
 * неизвестное значение открывает «Пользователь».
 */
function selectionFromSubTab(subTab: string | undefined, seq: number): ProfileSelection {
  const sub = String(subTab ?? '');
  if (!sub) return { section: 'user', seq };
  if (sub === 'reports' || sub === 'custom-report' || sub === 'archive') {
    return {
      section: 'reports',
      // profile-reports открывает «Комплексный отчёт», archive — архив.
      reportsView: sub === 'archive' ? 'archive' : sub === 'custom-report' ? 'comprehensive' : undefined,
      seq,
    };
  }
  if (sub === 'settings') return { section: 'settings', seq };
  if (sub === 'notifications') return { section: 'settings', settingsSection: 'notifications', seq };
  // На desktop секции «4.4 Телефон · APK» нет: deep-link ведёт в её аналог —
  // «4.4 Windows · система», иначе вкладка «Настройки» открывалась пустой.
  if (sub === 'settings-apk') return { section: 'settings', settingsSection: 'windows', seq };
  if (sub.startsWith('settings-')) {
    return { section: 'settings', settingsSection: sub.slice('settings-'.length), seq };
  }
  if (sub === 'user') return { section: 'user', seq };
  if (sub === 'diaries') return { section: 'diaries', diaryView: 'diary', seq };
  if (isProfileDiaryView(sub)) return { section: 'diaries', diaryView: sub, seq };
  return { section: 'user', seq };
}

/**
 * Ленивая вкладка с одним повтором импорта: React.lazy кэширует отклонённый
 * промис, поэтому повтор после 500 мс даёт шанс восстановиться без reload.
 */
function lazyProfileTab<T extends Record<string, any>>(loader: () => Promise<T>, name: keyof T & string) {
  return lazy(async () => {
    let mod: T;
    try {
      mod = await loader();
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
      mod = await loader();
    }
    return { default: mod[name] as React.ComponentType<any> };
  });
}

const ProfileLoading: React.FC<{ locale: Locale }> = ({ locale }) => (
  <div className="d-profile-loading" role="status" aria-live="polite" data-profile-loading="1">
    <span className="d-profile-loading-text">{pick(locale, 'Загрузка…', 'Loading…')}</span>
    <div className="d-profile-skeleton" aria-hidden="true">
      <span className="d-profile-skeleton-bar d-profile-skeleton-bar-lg" />
      <span className="d-profile-skeleton-bar" />
      <span className="d-profile-skeleton-bar d-profile-skeleton-bar-sm" />
    </div>
  </div>
);

export const DesktopProfileWorkspace: React.FC<DesktopScreenWrapperProps> = ({
  children,
  onBackHub,
  actions,
  subTab,
  onOpenRoute,
}) => {
  const locale = useLocale();
  const uid = useId().replace(/:/g, '');
  const panelId = `d-profile-panel-${uid}`;
  const sub = String(subTab ?? '');

  const [selection, setSelection] = useState<ProfileSelection>(() => selectionFromSubTab(sub, 0));
  const appliedSubRef = useRef(sub);
  const [classic, setClassic] = useState(false);
  // Счётчик попыток восстановления вкладки: пересоздаёт lazy-компоненты,
  // чтобы «Попробовать снова» реально повторил импорт чанка.
  const [tabRetry, setTabRetry] = useState(0);
  const tabRefs = useRef<Partial<Record<ProfileSectionId, HTMLButtonElement | null>>>({});

  const lazyTabs = useMemo(
    () => ({
      user: lazyProfileTab(() => import('../../screens/ProfileScreen_v2/ProfileUserTab'), 'ProfileUserTab'),
      diaries: lazyProfileTab(() => import('../../screens/ProfileScreen_v2/ProfileDiariesTab'), 'ProfileDiariesTab'),
      reports: lazyProfileTab(() => import('../../screens/ProfileScreen_v2/ProfileReportsTab'), 'ProfileReportsTab'),
      settings: lazyProfileTab(() => import('../../screens/ProfileScreen_v2/ProfileSettingsTab'), 'ProfileSettingsTab'),
    }),
    [tabRetry],
  );
  const { user: UserTab, diaries: DiariesTab, reports: ReportsTab, settings: SettingsTab } = lazyTabs;

  // Deep-link из App: переключаем раздел при изменении subTab снаружи. Повтор
  // того же значения (или ререндер с тем же subTab) локальный выбор не сбрасывает.
  useEffect(() => {
    if (sub === appliedSubRef.current) return;
    appliedSubRef.current = sub;
    setSelection((prev) => selectionFromSubTab(sub, prev.seq + 1));
    setClassic(false);
  }, [sub]);

  const navigate = useMemo(
    () =>
      onOpenRoute ? (screen: string) => onOpenRoute({ tab: screen as WorkspaceRoute['tab'], subTab: null }) : undefined,
    [onOpenRoute],
  );

  const retryTab = useCallback(() => setTabRetry((n) => n + 1), []);

  const selectSection = useCallback((section: ProfileSectionId) => {
    setClassic(false);
    setSelection((prev) => {
      if (prev.section === section) return prev;
      return { section, seq: prev.seq + 1 };
    });
  }, []);

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowDown') nextIndex = (index + 1) % PROFILE_SECTIONS.length;
    else if (event.key === 'ArrowUp') nextIndex = (index - 1 + PROFILE_SECTIONS.length) % PROFILE_SECTIONS.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = PROFILE_SECTIONS.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const nextId = PROFILE_SECTIONS[nextIndex].id;
    selectSection(nextId);
    tabRefs.current[nextId]?.focus();
  };

  const activeSection = selection.section;
  const activeMeta = PROFILE_SECTIONS.find((item) => item.id === activeSection) ?? PROFILE_SECTIONS[0];
  const activeLabel = pick(locale, activeMeta.ru, activeMeta.en);
  const tabsLabel = pick(locale, 'Разделы профиля', 'Profile sections');
  const quickLabel = pick(locale, 'Быстрые переходы', 'Quick links');

  return (
    <DesktopScreenShell section="profile" titleRu="Профиль" titleEn="Profile" onBackHub={onBackHub} actions={actions}>
      <div className="d-profile" data-profile-classic={classic ? '1' : '0'} data-profile-active-section={activeSection}>
        <aside className="d-profile-rail">
          <div className="d-profile-rail-tabs" role="tablist" aria-orientation="vertical" aria-label={tabsLabel}>
            {PROFILE_SECTIONS.map((section, index) => {
              const selected = section.id === activeSection;
              const label = pick(locale, section.ru, section.en);
              return (
                <button
                  key={section.id}
                  ref={(element) => {
                    tabRefs.current[section.id] = element;
                  }}
                  id={`d-profile-tab-${section.id}-${uid}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={classic ? undefined : panelId}
                  tabIndex={selected ? 0 : -1}
                  data-profile-section={section.id}
                  className={`d-profile-tab${selected ? ' is-active' : ''}`}
                  onClick={() => selectSection(section.id)}
                  onKeyDown={(event) => handleTabKeyDown(event, index)}
                >
                  <span className="d-profile-tab-icon" aria-hidden="true">
                    <DesktopIcon name={section.icon} size={16} />
                  </span>
                  <span className="d-profile-tab-label">{label}</span>
                </button>
              );
            })}
          </div>

          <div className="d-profile-rail-quick" role="group" aria-label={quickLabel}>
            <span className="d-profile-rail-heading" aria-hidden="true">
              {pick(locale, 'Переходы', 'Go to')}
            </span>
            {PROFILE_QUICK_LINKS.map((link) => {
              const label = pick(locale, link.ru, link.en);
              return (
                <button
                  key={link.id}
                  type="button"
                  className="d-profile-quick"
                  data-profile-quick={link.id}
                  disabled={!onOpenRoute}
                  title={label}
                  onClick={() => onOpenRoute?.({ tab: link.id, subTab: null })}
                >
                  <span className="d-profile-quick-icon" aria-hidden="true">
                    <DesktopIcon name={link.icon} size={16} />
                  </span>
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <div className="d-profile-rail-foot">
            <button
              type="button"
              className={`d-profile-classic-toggle${classic ? ' is-active' : ''}`}
              data-desktop-classic-toggle="1"
              aria-pressed={classic}
              onClick={() => setClassic((value) => !value)}
            >
              <span className="d-profile-tab-icon" aria-hidden="true">
                <DesktopIcon name="sidebar" size={16} />
              </span>
              <span>{pick(locale, 'Классический вид', 'Classic view')}</span>
            </button>
          </div>
        </aside>

        <div className="d-profile-content">
          {classic ? (
            <div className="d-profile-classic-body" data-profile-classic-body="1">
              {children}
            </div>
          ) : (
            <div
              id={panelId}
              role="tabpanel"
              aria-labelledby={`d-profile-tab-${activeSection}-${uid}`}
              className="d-profile-panel"
              data-profile-panel={activeSection}
              tabIndex={-1}
            >
              <Suspense fallback={<ProfileLoading locale={locale} />}>
                <ProfileErrorBoundary
                  key={`${activeSection}-${selection.seq}`}
                  tabName={activeLabel}
                  locale={locale}
                  onRetry={retryTab}
                >
                  {activeSection === 'user' && <UserTab />}
                  {activeSection === 'diaries' && (
                    <DiariesTab onNavigate={navigate} initialView={selection.diaryView || 'diary'} />
                  )}
                  {activeSection === 'reports' && (
                    <ReportsTab onNavigate={navigate} initialView={selection.reportsView} />
                  )}
                  {activeSection === 'settings' && (
                    <SettingsTab onNavigate={navigate} initialSection={selection.settingsSection} />
                  )}
                </ProfileErrorBoundary>
              </Suspense>
            </div>
          )}
        </div>
      </div>
    </DesktopScreenShell>
  );
};

export default DesktopProfileWorkspace;
