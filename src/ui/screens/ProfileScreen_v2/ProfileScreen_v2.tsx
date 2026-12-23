/**
 * ProfileScreen_v2 — экран Профиля.
 * Hero (карточки разделов + быстрые переходы) + вкладки
 * (Пользователь / Дневники / Отчёты / Настройки).
 * Auto-save внутри вкладок через debounce 500мс.
 *
 * «Режим тренера», «Календарь», «Заметки» и «Журнал» — самостоятельные
 * экраны (App: CoachScreen / CalendarScreen / NotesScreen / JournalScreen),
 * в профиле они доступны быстрыми переходами в hero.
 */
import React, { useState, useEffect, useRef, useMemo, lazy, Suspense } from 'react';
import { ProfileHero } from './ProfileHero';
import { ProfileSearchOverlay } from './ProfileSearchOverlay';
import { PROFILE_SEARCH_EVENT, type ProfileSearchDiaryView } from './profile-search-index';
// Вкладки грузятся по требованию: на первом входе профиль показывает только
// hero-плитки, а вкладки весят больше мегабайта (дневники, отчёты).
// См. docs/UI-PERF-PASS-2026-11.md.
function lazyProfileTab<T extends Record<string, any>>(loader: () => Promise<T>, name: keyof T & string) {
  return lazy(async () => {
    // Один повтор при сбое загрузки чанка вкладки: React.lazy кэширует
    // отклонённый промис, поэтому без повтора «Попробовать снова» не помогал.
    let mod: T;
    try {
      mod = await loader();
    } catch {
      await new Promise((r) => setTimeout(r, 500));
      mod = await loader();
    }
    return { default: mod[name] as React.ComponentType<any> };
  });
}

import { useProfileRefresh, getSnapshotsCount, undoLastSnapshot } from '../../../core/profile-manager';
import { onAnyProfileChange } from '../../../core/profile-events';
import { registerBackInterceptor } from '../../../core/native-bridge';

type ProfileDiaryView = 'diary' | 'sleep' | 'bp' | 'weight' | 'measurements' | 'injection' | 'cardio' | 'health';
const PROFILE_DIARY_VIEWS: ProfileDiaryView[] = [
  'diary',
  'sleep',
  'bp',
  'weight',
  'measurements',
  'injection',
  'cardio',
  'health',
];
import { colors, withAlpha } from './ui';
import { NativeIcon, type NativeIconName } from '../../native/NativeIcons';
import { pick, tr, useLocale, type Locale } from './profile-i18n';

export class ProfileErrorBoundary extends React.Component<
  { children: React.ReactNode; tabName: string; onRetry?: () => void; locale?: Locale },
  { hasError: boolean; error: any; attempt: number }
> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false, error: null, attempt: 0 };
  }
  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }
  componentDidCatch(error: any, errorInfo: any) {
    console.error('[ProfileErrorBoundary]', this.props.tabName, error, errorInfo);
  }
  handleRetry = () => {
    // Сбрасываем boundary и перемонтируем вкладку новым key. Родитель по
    // onRetry пересоздаёт lazy-компоненты: React.lazy кэширует отклонённый
    // импорт, поэтому простой reset сразу снова бросил бы ту же ошибку.
    // Без location.reload — состояние экрана и навигации сохраняется.
    try {
      this.props.onRetry?.();
    } catch {
      /* родитель уже размонтирован */
    }
    this.setState((s) => ({ hasError: false, error: null, attempt: s.attempt + 1 }));
  };
  render() {
    if (this.state.hasError) {
      const locale = this.props.locale ?? 'ru';
      return (
        <div role="alert" data-profile-error-boundary="1" style={{ padding: 20, color: colors.danger }}>
          <h3 style={{ marginBottom: 8, color: '#fff', fontSize: 16 }}>
            {pick(
              locale,
              `Не удалось открыть вкладку «${this.props.tabName}»`,
              `Could not open the «${this.props.tabName}» tab`,
            )}
          </h3>
          <div style={{ fontSize: 13, color: colors.textMuted, lineHeight: 1.45, marginBottom: 12 }}>
            {pick(
              locale,
              'Данные сохранены на устройстве. Попробуйте открыть вкладку заново — если ошибка повторится, перезагрузите приложение.',
              'Your data is saved on the device. Try opening the tab again — if the error repeats, reload the app.',
            )}
          </div>
          <details style={{ marginBottom: 12 }}>
            <summary
              style={{
                cursor: 'pointer',
                fontSize: 13,
                minHeight: 44,
                display: 'flex',
                alignItems: 'center',
                color: colors.textMuted,
              }}
            >
              {tr(locale, 'Технические детали')}
            </summary>
            <pre
              style={{
                fontSize: 11,
                whiteSpace: 'pre-wrap',
                maxHeight: 180,
                overflow: 'auto',
                color: colors.textMuted,
              }}
            >
              {String(this.state.error)}
            </pre>
          </details>
          <button
            type="button"
            onClick={this.handleRetry}
            className="pf-error-retry"
            style={{
              minHeight: 44,
              minWidth: 44,
              padding: '10px 18px',
              borderRadius: 12,
              border: 'none',
              background: colors.primary,
              color: 'var(--accent-contrast, #04222a)',
              fontSize: 14,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {tr(locale, 'Попробовать снова')}
          </button>
        </div>
      );
    }
    return <React.Fragment key={`tab-attempt-${this.state.attempt}`}>{this.props.children}</React.Fragment>;
  }
}

type Tab = 'user' | 'diaries' | 'settings' | 'reports';

const TAB_META: Record<Tab, { icon: NativeIconName; title: string; titleEn: string; color: string }> = {
  user: { icon: 'user', title: 'Пользователь', titleEn: 'User', color: colors.primary },
  diaries: { icon: 'notebook', title: 'Дневники', titleEn: 'Diaries', color: colors.orange },
  reports: { icon: 'chart', title: 'Отчёты', titleEn: 'Reports', color: colors.blue },
  settings: { icon: 'sliders', title: 'Настройки', titleEn: 'Settings', color: colors.purple },
};

/**
 * Вкладки в поднавигации профиля. Инструменты тренера (журнал, заметки,
 * планер) и сам режим тренера вынесены в самостоятельные экраны и доступны
 * из hero быстрыми переходами.
 */
const PROFILE_NAV_TABS: Tab[] = ['user', 'diaries', 'reports', 'settings'];

const isTab = (v: unknown): v is Tab => v === 'user' || v === 'diaries' || v === 'reports' || v === 'settings';

/**
 * Ctrl+Z — глобальный undo профиля. Его нельзя перехватывать, когда ввод идёт
 * в поле/contentEditable или когда поверх профиля открыт модальный слой
 * (PVE, дневник, заметки, поиск, календарь, отчёты): там свой контекст и
 * собственный undo/фокус. Открытый слой проверяем по DOM, а не только по
 * цели события: фокус после открытия может остаться на body или уйти под
 * оверлей, но undo профиля всё равно не должен срабатывать.
 */
const OVERLAY_SELECTOR =
  '[role="dialog"][aria-modal="true"], [role="alertdialog"], [data-profile-search-dialog], [data-profile-search-overlay], [data-planner="detail"], [data-notes="viewer"], [data-hero-avatar="overlay"], .pf-pve-overlay, .dm-overlay, .pf-search-overlay';

const isUndoBlockedTarget = (target: EventTarget | null): boolean => {
  if (!target || typeof (target as Element).closest !== 'function') return false;
  const el = target as Element;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if ((el as HTMLElement).isContentEditable) return true;
  if (el.closest('[contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]')) return true;
  return el.closest(OVERLAY_SELECTOR) !== null;
};

const hasOpenProfileOverlay = (): boolean =>
  typeof document !== 'undefined' && document.querySelector(OVERLAY_SELECTOR) !== null;

export const ProfileScreen_v2: React.FC<{ onNavigate?: (screen: string) => void; initialSubTab?: string }> = ({
  onNavigate,
  initialSubTab,
}) => {
  useProfileRefresh();
  const locale = useLocale();
  const [tab, setTab] = useState<Tab | null>(null);
  // Счётчик попыток восстановления вкладки: по нему пересоздаются lazy-
  // компоненты, чтобы «Попробовать снова» реально повторял импорт чанка.
  const [tabRetry, setTabRetry] = useState(0);
  const lazyTabs = useMemo(
    () => ({
      user: lazyProfileTab(() => import('./ProfileUserTab'), 'ProfileUserTab'),
      diaries: lazyProfileTab(() => import('./ProfileDiariesTab'), 'ProfileDiariesTab'),
      reports: lazyProfileTab(() => import('./ProfileReportsTab'), 'ProfileReportsTab'),
      settings: lazyProfileTab(() => import('./ProfileSettingsTab'), 'ProfileSettingsTab'),
    }),
    [tabRetry],
  );
  const { user: UserTab, diaries: DiariesTab, reports: ReportsTab, settings: SettingsTab } = lazyTabs;
  const [settingsSection, setSettingsSection] = useState<string | undefined>(undefined);
  const [diaryInitialView, setDiaryInitialView] = useState<ProfileDiaryView | undefined>(undefined);
  const [reportsInitialView, setReportsInitialView] = useState<'archive' | 'comprehensive' | 'blocks' | undefined>(
    undefined,
  );
  const [undoAvailable, setUndoAvailable] = useState(false);
  // Переход из глобального поиска в тот же дневник/архив повторно должен
  // переоткрывать нужный слой, даже если initialView не изменился.
  const [searchJumpNonce, setSearchJumpNonce] = useState(0);
  const consumedSubRef = useRef('');
  const tabRef = useRef<Tab | null>(null);
  tabRef.current = tab;

  const openHero = () => {
    setTab(null);
    // Диплинк одноразовый: после возврата в hero повторный вход во вкладку
    // открывает её список, а не старый дневник/архив.
    setSettingsSection(undefined);
    setDiaryInitialView(undefined);
    setReportsInitialView(undefined);
  };

  const selectTab = (next: Tab) => {
    setTab(next);
    if (next !== 'diaries') setDiaryInitialView(undefined);
    if (next !== 'reports') setReportsInitialView(undefined);
    if (next !== 'settings') setSettingsSection(undefined);
  };

  const openDiaryFromSearch = (view: ProfileSearchDiaryView) => {
    setSettingsSection(undefined);
    setReportsInitialView(undefined);
    setDiaryInitialView(view);
    setSearchJumpNonce((n) => n + 1);
    setTab('diaries');
  };

  const openReportsArchiveFromSearch = () => {
    setSettingsSection(undefined);
    setDiaryInitialView(undefined);
    setReportsInitialView('archive');
    setSearchJumpNonce((n) => n + 1);
    setTab('reports');
  };

  // Deep-link из App: открываем конкретную вкладку/подраздел один раз
  // (повторный вход во вкладку после возврата в hero — обычный список).
  useEffect(() => {
    const sub = String(initialSubTab ?? '');
    if (!sub || consumedSubRef.current === sub) return;
    consumedSubRef.current = sub;
    if (sub === 'reports' || sub === 'custom-report' || sub === 'archive') {
      // profile-reports (subTab 'reports') открывает дефолтный «Комплексный отчёт»
      // (initialView undefined), а не «Отчёты по блокам».
      setReportsInitialView(sub === 'archive' ? 'archive' : sub === 'custom-report' ? 'comprehensive' : undefined);
      setTab('reports');
    } else if (sub === 'settings') {
      setSettingsSection(undefined);
      setTab('settings');
    } else if (sub === 'notifications') {
      setSettingsSection('notifications');
      setTab('settings');
    } else if (sub.startsWith('settings-')) {
      setSettingsSection(sub.slice('settings-'.length));
      setTab('settings');
    } else if (isTab(sub)) {
      setTab(sub);
    } else if (PROFILE_DIARY_VIEWS.includes(sub as ProfileDiaryView) || sub === 'diaries') {
      setDiaryInitialView(sub === 'diaries' ? 'diary' : (sub as ProfileDiaryView));
      setTab('diaries');
    } else if (sub === 'coach' || sub === 'notes' || sub === 'planner' || sub === 'log') {
      // Старые диплинки: инструменты вынесены в самостоятельные экраны.
      const target = sub === 'log' ? 'athlete-log' : sub;
      onNavigate?.(target);
    } else if (sub.startsWith('note:') || sub.startsWith('task:')) {
      // Динамический deep-link из глобального поиска (заметка/задача): App
      // маршрутизирует префикс в «Заметки»/«Календарь» с тем же subtab.
      onNavigate?.(sub);
    }
  }, [initialSubTab, onNavigate]);

  // Подписка на event-bus вместо polling
  useEffect(() => {
    setUndoAvailable(getSnapshotsCount() > 0);
    const unsub = onAnyProfileChange(() => {
      setUndoAvailable(getSnapshotsCount() > 0);
    });
    return unsub;
  }, []);

  // Глобальный Ctrl+Z для undo (только вне полей ввода, contentEditable и
  // открытых модальных слоёв — см. OVERLAY_SELECTOR / isUndoBlockedTarget).
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key !== 'z' || e.shiftKey) return;
      // Другой обработчик (модалка, планировщик, поле) уже обработал undo.
      if (e.defaultPrevented) return;
      // Слой открыт — блокируем независимо от того, где сейчас фокус.
      if (hasOpenProfileOverlay()) return;
      if (isUndoBlockedTarget(e.target)) {
        return; // Не перехватываем undo в тексте
      }
      e.preventDefault();
      try {
        undoLastSnapshot();
      } catch {
        /* undoLastSnapshot уже изолирует ошибки хранилища — UI не падает */
      }
      setUndoAvailable(getSnapshotsCount() > 0);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  // Android hardware Back в профиле: сначала закрывает вкладку до hero, а уже
  // потом глобальный обработчик App уводит на главную. Регистрируем ОДИН раз
  // при монтировании профиля (до эффектов дочерних вкладок), чтобы LIFO-
  // перехватчики вложенных слоёв (дневник/модалка) всегда были выше этого.
  const openHeroRef = useRef(openHero);
  openHeroRef.current = openHero;
  useEffect(() => {
    return registerBackInterceptor(() => {
      if (tabRef.current === null) return false;
      openHeroRef.current();
      return true;
    });
  }, []);

  const searchOverlay = (
    <ProfileSearchOverlay
      onNavigate={onNavigate}
      onOpenDiary={openDiaryFromSearch}
      onOpenReportsArchive={openReportsArchiveFromSearch}
    />
  );

  if (tab === null) {
    return (
      <>
        <ProfileHero onSelectTab={selectTab} onNavigate={onNavigate} />
        {searchOverlay}
      </>
    );
  }

  const meta = TAB_META[tab];
  const metaTitle = pick(locale, meta.title, meta.titleEn);
  const tabs = PROFILE_NAV_TABS;

  return (
    <div
      className="profile-inner pf-inner ath-scope"
      style={{
        display: 'flex',
        flexDirection: 'column',
        // Забираем ровно доступную высоту flex-колонки App (баннеры/сейф-зона
        // учитываются сами); height остаётся фолбэком вне flex-контейнера.
        flex: '1 1 0',
        height: 'calc(100dvh - 120px)',
        minHeight: 0,
      }}
    >
      {/* Хедер вкладки — в потоке, плоская поверхность Athletic Precision */}
      <div
        className="profile-head pf-head"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          // Справа — место под глобальные Sync/EN (absolute top-right), сверху — TG safe-top на web.
          padding: 'calc(var(--tg-safe-top, 0px) + 10px) 104px 10px 12px',
          flexShrink: 0,
          background: 'var(--surface-1, #12161d)',
          borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
          position: 'static',
        }}
      >
        <button
          type="button"
          onClick={openHero}
          aria-label={tr(locale, 'Назад к hero')}
          className="pf-head-back"
          style={{
            padding: 0,
            cursor: 'pointer',
            fontSize: 17,
            color: 'var(--text, #f8fafc)',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            background: 'var(--surface-2, #181d26)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 44,
            minWidth: 44,
            borderRadius: 'var(--ath-radius-sm, 10px)',
          }}
        >
          ←
        </button>
        <span
          aria-hidden="true"
          className="pf-head-icon"
          style={{
            width: 36,
            height: 36,
            borderRadius: 'var(--ath-radius-sm, 10px)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: meta.color,
            background: withAlpha(meta.color, '1f'),
            border: `1px solid ${withAlpha(meta.color, '44')}`,
            flexShrink: 0,
          }}
        >
          <NativeIcon name={meta.icon} size={18} />
        </span>
        <div className="pf-head-title" style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
          <div
            title={metaTitle}
            style={{
              fontSize: 16,
              fontWeight: 800,
              color: 'var(--text, #f8fafc)',
              letterSpacing: -0.3,
              lineHeight: 1.15,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {metaTitle}
          </div>
          <div
            style={{
              fontSize: 10,
              color: 'var(--text-dim, rgba(248,250,252,0.68))',
              fontWeight: 600,
              letterSpacing: '0.4px',
              marginTop: 1,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {tab === 'reports' ? tr(locale, 'ОТЧЁТЫ И АРХИВ') : tr(locale, 'АВТО-СОХРАНЕНИЕ ВКЛЮЧЕНО')}
          </div>
        </div>
        <button
          type="button"
          className="pf-head-search"
          data-profile-search-open="head"
          onClick={() => {
            try {
              window.dispatchEvent(new CustomEvent(PROFILE_SEARCH_EVENT));
            } catch {
              /* среда без CustomEvent */
            }
          }}
          aria-label={tr(locale, 'Поиск по профилю')}
          title={tr(locale, 'Поиск по профилю')}
          style={{
            padding: 0,
            cursor: 'pointer',
            color: 'var(--text, #f8fafc)',
            border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
            background: 'var(--surface-2, #181d26)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 44,
            minWidth: 44,
            borderRadius: 'var(--ath-radius-sm, 10px)',
            flexShrink: 0,
          }}
        >
          <NativeIcon name="search" size={18} />
        </button>
        <div className="pf-head-undo-row">
          <UndoButton undoAvailable={undoAvailable} setUndoAvailable={setUndoAvailable} />
        </div>
      </div>
      {/* Поднавигация по разделам профиля — без возврата в hero */}
      <div
        className="pf-subnav"
        role="navigation"
        aria-label={tr(locale, 'Разделы профиля')}
        style={{
          display: 'flex',
          gap: 6,
          padding: '8px 12px',
          flexShrink: 0,
          overflowX: 'auto',
          scrollbarWidth: 'none',
          background: 'var(--surface-1, #12161d)',
          borderBottom: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
        }}
      >
        {tabs.map((t) => {
          const m = TAB_META[t];
          const mTitle = pick(locale, m.title, m.titleEn);
          const active = t === tab;
          return (
            <button
              key={t}
              type="button"
              onClick={() => selectTab(t)}
              aria-label={pick(locale, `Раздел ${m.title}`, `Section ${m.titleEn}`)}
              aria-current={active ? 'page' : undefined}
              data-active={active}
              className="pf-subnav-btn"
              style={{
                flexShrink: 0,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                padding: '8px 13px',
                borderRadius: 'var(--ath-radius-sm, 10px)',
                cursor: 'pointer',
                fontSize: 12.5,
                fontWeight: active ? 800 : 700,
                minHeight: 44,
                whiteSpace: 'nowrap',
                border: `1px solid ${active ? 'var(--accent-line, rgba(0, 230, 138, 0.45))' : 'var(--border-subtle, rgba(255,255,255,0.08))'}`,
                background: active ? 'var(--accent-soft, rgba(0, 230, 138, 0.14))' : 'transparent',
                color: active ? 'var(--accent, #00e68a)' : 'var(--text-dim, rgba(248,250,252,0.68))',
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  display: 'inline-flex',
                  color: active ? 'var(--accent, #00e68a)' : 'var(--text-muted, rgba(248,250,252,0.58))',
                }}
              >
                <NativeIcon name={m.icon} size={14} />
              </span>
              {mTitle}
            </button>
          );
        })}
      </div>
      <div
        className="profile-body"
        style={{
          flex: '1 1 0',
          height: 0,
          minHeight: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
          padding:
            '12px 12px calc(var(--nav-height, 68px) + max(env(safe-area-inset-bottom, 0px), var(--tg-safe-bottom, 0px)) + 28px)',
          scrollbarWidth: 'thin',
          scrollbarColor: `${colors.border} transparent`,
          WebkitOverflowScrolling: 'touch',
          background: 'var(--surface-canvas, #090b0f)',
        }}
      >
        <Suspense
          fallback={
            <div
              role="status"
              aria-label={tr(locale, 'Загрузка раздела профиля')}
              style={{ padding: '16px 4px', display: 'flex', flexDirection: 'column', gap: 10 }}
            >
              {[72, 120, 92].map((h, i) => (
                <div
                  key={i}
                  style={{
                    height: h,
                    borderRadius: 'var(--ath-radius, 14px)',
                    background: 'var(--surface-2, #181d26)',
                    border: '1px solid var(--border-subtle, rgba(255,255,255,0.08))',
                    animation: 'pf-pulse 1.4s ease-in-out infinite',
                  }}
                />
              ))}
              <style>{'@keyframes pf-pulse { 0%,100% { opacity: .55 } 50% { opacity: .95 } }'}</style>
            </div>
          }
        >
          {tab === 'user' && (
            <ProfileErrorBoundary
              key="user"
              tabName={pick(locale, 'Пользователь', 'User')}
              locale={locale}
              onRetry={() => setTabRetry((n) => n + 1)}
            >
              <UserTab />
            </ProfileErrorBoundary>
          )}
          {tab === 'diaries' && (
            <ProfileErrorBoundary
              key="diaries"
              tabName={pick(locale, 'Дневники', 'Diaries')}
              locale={locale}
              onRetry={() => setTabRetry((n) => n + 1)}
            >
              <DiariesTab
                key={`diaries-search-${searchJumpNonce}`}
                onNavigate={onNavigate}
                initialView={diaryInitialView || 'diary'}
              />
            </ProfileErrorBoundary>
          )}
          {tab === 'settings' && (
            <ProfileErrorBoundary
              key="settings"
              tabName={pick(locale, 'Настройки', 'Settings')}
              locale={locale}
              onRetry={() => setTabRetry((n) => n + 1)}
            >
              <SettingsTab onNavigate={onNavigate} initialSection={settingsSection} />
            </ProfileErrorBoundary>
          )}
          {tab === 'reports' && (
            <ProfileErrorBoundary
              key="reports"
              tabName={pick(locale, 'Отчёты', 'Reports')}
              locale={locale}
              onRetry={() => setTabRetry((n) => n + 1)}
            >
              <ReportsTab
                key={`reports-search-${searchJumpNonce}`}
                onNavigate={onNavigate}
                initialView={reportsInitialView}
              />
            </ProfileErrorBoundary>
          )}
        </Suspense>
      </div>
      {searchOverlay}
    </div>
  );
};

const UndoButton: React.FC<{ undoAvailable: boolean; setUndoAvailable: (v: boolean) => void }> = ({
  undoAvailable,
  setUndoAvailable,
}) => {
  const locale = useLocale();
  if (!undoAvailable) return null;
  return (
    <button
      type="button"
      onClick={() => {
        try {
          undoLastSnapshot();
        } catch {
          /* undoLastSnapshot изолирует ошибки хранилища */
        }
        setUndoAvailable(getSnapshotsCount() > 0);
      }}
      aria-label={tr(locale, 'Отменить последнее изменение (Ctrl+Z)')}
      title={tr(locale, 'Отменить (Ctrl+Z)')}
      className="pf-undo"
      style={{
        background: 'var(--surface-2, #181d26)',
        border: '1px solid var(--border-strong, rgba(255,255,255,0.16))',
        color: 'var(--text, #f8fafc)',
        padding: '8px 14px',
        borderRadius: 'var(--ath-radius-sm, 10px)',
        fontSize: 12,
        fontWeight: 800,
        cursor: 'pointer',
        minHeight: 44,
        flexShrink: 0,
      }}
    >
      {tr(locale, '↩ Отменить')}
    </button>
  );
};
