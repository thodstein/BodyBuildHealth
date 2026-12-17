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
import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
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

const ProfileUserTab = lazyProfileTab(() => import('./ProfileUserTab'), 'ProfileUserTab');
const ProfileDiariesTab = lazyProfileTab(() => import('./ProfileDiariesTab'), 'ProfileDiariesTab');
const ProfileReportsTab = lazyProfileTab(() => import('./ProfileReportsTab'), 'ProfileReportsTab');
const ProfileSettingsTab = lazyProfileTab(() => import('./ProfileSettingsTab'), 'ProfileSettingsTab');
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
import { colors } from './ui';
import { NativeIcon, type NativeIconName } from '../../native/NativeIcons';

class ProfileErrorBoundary extends React.Component<
  { children: React.ReactNode; tabName: string },
  { hasError: boolean; error: any }
> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }
  componentDidCatch(error: any, errorInfo: any) {
    console.error('[ProfileErrorBoundary]', this.props.tabName, error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: 20, color: colors.danger }}>
          <h3>Не удалось открыть вкладку «{this.props.tabName}»</h3>
          <div style={{ fontSize: 12, color: colors.textMuted, lineHeight: 1.45, marginBottom: 10 }}>
            Данные сохранены на устройстве. Попробуйте открыть вкладку заново — если ошибка повторится, перезагрузите
            приложение.
          </div>
          <details style={{ marginBottom: 10 }}>
            <summary style={{ cursor: 'pointer', fontSize: 11 }}>Технические детали</summary>
            <pre style={{ fontSize: 10, whiteSpace: 'pre-wrap', maxHeight: 180, overflow: 'auto' }}>
              {String(this.state.error)}
            </pre>
          </details>
          <button
            type="button"
            onClick={() => {
              // React.lazy кэширует отклонённый импорт чанка вкладки: простой
              // сброс boundary сразу снова бросит ту же ошибку. Перезагружаем
              // экран, чтобы модуль чанка запросился заново (состояние профиля
              // уже в localStorage).
              try {
                window.location.reload();
              } catch {
                this.setState({ hasError: false, error: null });
              }
            }}
          >
            Попробовать снова
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

type Tab = 'user' | 'diaries' | 'settings' | 'reports';

const TAB_META: Record<Tab, { icon: NativeIconName; title: string; color: string }> = {
  user: { icon: 'user', title: 'Пользователь', color: colors.primary },
  diaries: { icon: 'notebook', title: 'Дневники', color: colors.orange },
  reports: { icon: 'chart', title: 'Отчёты', color: colors.blue },
  settings: { icon: 'sliders', title: 'Настройки', color: colors.purple },
};

/**
 * Вкладки в поднавигации профиля. Инструменты тренера (журнал, заметки,
 * планер) и сам режим тренера вынесены в самостоятельные экраны и доступны
 * из hero быстрыми переходами.
 */
const PROFILE_NAV_TABS: Tab[] = ['user', 'diaries', 'reports', 'settings'];

const isTab = (v: unknown): v is Tab => v === 'user' || v === 'diaries' || v === 'reports' || v === 'settings';

export const ProfileScreen_v2: React.FC<{ onNavigate?: (screen: string) => void; initialSubTab?: string }> = ({
  onNavigate,
  initialSubTab,
}) => {
  useProfileRefresh();
  const [tab, setTab] = useState<Tab | null>(null);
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

  // Глобальный Ctrl+Z для undo (только вне input/textarea/select)
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) {
        const target = e.target as HTMLElement;
        if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') {
          return; // Не перехватываем undo в текстовых полях
        }
        e.preventDefault();
        undoLastSnapshot();
        setUndoAvailable(getSnapshotsCount() > 0);
      }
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
  const tabs = PROFILE_NAV_TABS;

  return (
    <div
      className="profile-inner pf-inner"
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
      {/* Sticky-хедер вкладки — современный APK */}
      <div
        className="profile-head pf-head"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          // Справа — место под глобальные Sync/EN (absolute top-right), сверху — TG safe-top на web.
          padding: 'calc(var(--tg-safe-top, 0px) + 10px) 104px 10px 12px',
          flexShrink: 0,
          background: 'rgba(16,16,18,0.85)',
          backdropFilter: 'blur(20px) saturate(160%)',
          WebkitBackdropFilter: 'blur(20px) saturate(160%)',
          borderBottom: '1px solid rgba(255,255,255,0.08)',
          position: 'static',
          top: 0,
          zIndex: 20,
        }}
      >
        <button
          onClick={openHero}
          aria-label="Назад к hero"
          className="pf-head-back"
          style={{
            padding: 0,
            cursor: 'pointer',
            fontSize: 17,
            color: '#fff',
            border: '1px solid rgba(255,255,255,0.12)',
            background: 'rgba(255,255,255,0.06)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 44,
            minWidth: 44,
            borderRadius: 13,
          }}
        >
          ←
        </button>
        <span
          aria-hidden="true"
          style={{
            width: 36,
            height: 36,
            borderRadius: 12,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: meta.color,
            background: `linear-gradient(135deg, ${meta.color}2e, ${meta.color}0d)`,
            border: `1px solid ${meta.color}44`,
            flexShrink: 0,
          }}
        >
          <NativeIcon name={meta.icon} size={18} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 16, fontWeight: 800, color: '#fff', letterSpacing: -0.3, lineHeight: 1.15 }}>
            {meta.title}
          </div>
          <div
            style={{
              fontSize: 10,
              color: 'rgba(255,255,255,0.55)',
              fontWeight: 600,
              letterSpacing: '0.4px',
              marginTop: 1,
            }}
          >
            {tab === 'reports' ? 'ОТЧЁТЫ И АРХИВ' : 'АВТО-СОХРАНЕНИЕ ВКЛЮЧЕНО'}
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
          aria-label="Поиск по профилю"
          title="Поиск по профилю"
          style={{
            padding: 0,
            cursor: 'pointer',
            color: '#fff',
            border: '1px solid rgba(255,255,255,0.12)',
            background: 'rgba(255,255,255,0.06)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 44,
            minWidth: 44,
            borderRadius: 13,
            flexShrink: 0,
          }}
        >
          <NativeIcon name="search" size={18} />
        </button>
        <UndoButton undoAvailable={undoAvailable} setUndoAvailable={setUndoAvailable} />
      </div>
      {/* Поднавигация по разделам профиля — без возврата в hero */}
      <div
        className="pf-subnav"
        role="navigation"
        aria-label="Разделы профиля"
        style={{
          display: 'flex',
          gap: 8,
          padding: '10px 12px',
          flexShrink: 0,
          overflowX: 'auto',
          scrollbarWidth: 'none',
          background: 'rgba(16,16,18,0.85)',
          borderBottom: '1px solid rgba(255,255,255,0.08)',
        }}
      >
        {tabs.map((t) => {
          const m = TAB_META[t];
          const active = t === tab;
          return (
            <button
              key={t}
              type="button"
              onClick={() => selectTab(t)}
              aria-label={`Раздел ${m.title}`}
              aria-current={active ? 'page' : undefined}
              data-active={active}
              className="pf-subnav-btn"
              style={{
                flexShrink: 0,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                padding: '8px 15px',
                borderRadius: 999,
                cursor: 'pointer',
                fontSize: 12.5,
                fontWeight: 800,
                minHeight: 44,
                whiteSpace: 'nowrap',
                border: `1px solid ${active ? m.color : 'rgba(255,255,255,0.10)'}`,
                background: active ? `linear-gradient(135deg, ${m.color}30, ${m.color}12)` : 'rgba(255,255,255,0.04)',
                color: active ? '#fff' : 'rgba(255,255,255,0.7)',
                boxShadow: active ? `0 4px 16px ${m.color}33, inset 0 1px 0 rgba(255,255,255,0.12)` : 'none',
              }}
            >
              <span
                aria-hidden="true"
                style={{ display: 'inline-flex', color: active ? m.color : 'rgba(255,255,255,0.6)' }}
              >
                <NativeIcon name={m.icon} size={14} />
              </span>
              {m.title}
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
          background:
            'radial-gradient(120% 40% at 50% 0%, rgba(var(--profile-accent-rgb, 52, 211, 153), 0.06), transparent 70%)',
        }}
      >
        <Suspense
          fallback={
            <div
              role="status"
              aria-label="Загрузка раздела профиля"
              style={{ padding: '16px 4px', display: 'flex', flexDirection: 'column', gap: 10 }}
            >
              {[72, 120, 92].map((h, i) => (
                <div
                  key={i}
                  style={{
                    height: h,
                    borderRadius: 18,
                    background: 'rgba(255,255,255,0.05)',
                    border: '1px solid rgba(255,255,255,0.07)',
                    animation: 'pf-pulse 1.4s ease-in-out infinite',
                  }}
                />
              ))}
              <style>{'@keyframes pf-pulse { 0%,100% { opacity: .55 } 50% { opacity: .95 } }'}</style>
            </div>
          }
        >
          {tab === 'user' && (
            <ProfileErrorBoundary key="user" tabName="Пользователь">
              <ProfileUserTab />
            </ProfileErrorBoundary>
          )}
          {tab === 'diaries' && (
            <ProfileErrorBoundary key="diaries" tabName="Дневники">
              <ProfileDiariesTab
                key={`diaries-search-${searchJumpNonce}`}
                onNavigate={onNavigate}
                initialView={diaryInitialView || 'diary'}
              />
            </ProfileErrorBoundary>
          )}
          {tab === 'settings' && (
            <ProfileErrorBoundary key="settings" tabName="Настройки">
              <ProfileSettingsTab onNavigate={onNavigate} initialSection={settingsSection} />
            </ProfileErrorBoundary>
          )}
          {tab === 'reports' && (
            <ProfileErrorBoundary key="reports" tabName="Отчёты">
              <ProfileReportsTab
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
  if (!undoAvailable) return null;
  return (
    <button
      onClick={() => {
        undoLastSnapshot();
        setUndoAvailable(getSnapshotsCount() > 0);
      }}
      aria-label="Отменить последнее изменение (Ctrl+Z)"
      title="Отменить (Ctrl+Z)"
      className="pf-undo"
      style={{
        background: 'linear-gradient(135deg, rgba(59,130,246,0.22), rgba(59,130,246,0.10))',
        border: '1px solid rgba(59,130,246,0.4)',
        color: '#fff',
        padding: '8px 14px',
        borderRadius: 12,
        fontSize: 12,
        fontWeight: 800,
        cursor: 'pointer',
        minHeight: 44,
        flexShrink: 0,
      }}
    >
      ↩ Отменить
    </button>
  );
};
