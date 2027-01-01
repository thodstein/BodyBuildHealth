import React, { useState, useRef, useEffect, useCallback, Suspense } from 'react';
import { registry } from './core/data/registry';
import { localIsoDate } from './core/local-date';
import { storeExerciseSheetDeepLink, storeSummaryPeriodDeepLink } from './core/widget-deep-link';
import { hasPendingQuickSet, markPendingQuickSet } from './core/widget-quick-set';
import { DashboardScreen } from './ui/screens/DashboardScreen';
import { InfoErrorBoundary } from './ui/components/InfoErrorBoundary';

import { ToastContainer } from './ui/ToastContainer';
import { toastStore } from './core/toast';
import { KvUpdateBanner } from './ui/KvUpdateBanner';
import { KvErrorBanner } from './ui/KvErrorBanner';
import { DataSpaceBanner } from './ui/DataSpaceBanner';
import { CoachCornerButton } from './ui/CoachCornerButton';
import { rememberScreen, restoreScreen } from './core/space-return';
import { KvSyncButton } from './ui/KvSyncButton';
import { getLocale, setLocale, useLocale } from './data/interactions-labels';
import { isNativeApp, isDesktopApp } from './core/app-platform';
import {
  desktopConsumeDeepLink,
  desktopGetIdleSeconds,
  desktopOnDeepLink,
  desktopOnLockNow,
  desktopOnSystemLock,
  desktopOnWindowRoute,
  desktopOnWindowVisibility,
} from './core/desktop-bridge';
import {
  createDesktopDeepLinkDeduper,
  normalizeDesktopDeepLink,
  type WidgetLaunchInput,
} from './core/desktop-deep-link-target';
import { isDesktopAutoLockDue, isDesktopLockEnabled, loadDesktopLock } from './core/desktop-lock';
import {
  getActiveTab,
  getWorkspaceState,
  initDesktopWorkspaceFromStorage,
  useDesktopWorkspace,
  workspaceActions,
} from './core/desktop-workspace-store';
import { isWorkspaceSection, type WorkspaceRoute } from './core/desktop-workspace';
import {
  setupNativeBackButton,
  runBackInterceptors,
  haptics,
  isBiometricAvailable,
  authenticateWithBiometrics,
} from './core/native-bridge';
import { useSwipeTabs } from './ui/native/useSwipeTabs';
import { NativeOfflinePill } from './ui/native/NativeOfflinePill';
import { WebOfflinePill } from './ui/native/WebOfflinePill';
import { getNavBadges } from './ui/native/nav-badges';
import { logQuickWater } from './ui/native/quick-water';
import { HeroImg } from './ui/HeroImg';
import { AppContextBar, AppDock, AppOverlays, AppSideRail } from './ui/shell/AppChrome';
import { HealthHub } from './ui/HealthHub';
import {
  dispatchTrainingOpenTab,
  TRAINING_STUDIO_REQUEST_EVENT,
} from './ui/screens/TrainingScreen_parts/training-open-tab';
import { isHealthTab, isToolTab, nextSwipeTab, rememberNav, type QuickActionId } from './ui/nav-registry';
import type { PaletteAction } from './ui/nav-palette';

/* ── Экраны — по требованию ───────────────────────────────────────────────
 * Раньше все экраны и их движки лежали в главном бандле и разбирались при
 * старте: пользователь видел один экран, а грузился весь апп. Теперь каждый
 * экран — отдельный чанк. «Домашний» остаётся в главном бандле (он первым
 * показывается), остальные подтягиваются при первом открытии.
 * В АПК ассеты локальные — после старта чанки прогреваются в простое, чтобы
 * переключение вкладок было мгновенным. В веб/TG прогреваем только при
 * наведении/тапе на вкладку (не тянем мегабайты на мобильном трафике). */
function lazyScreen(loader: () => Promise<any>, name: string) {
  return React.lazy(async () => {
    // Один повтор при сбое загрузки чанка (обрыв сети/обновление WebView):
    // вторая ошибка уходит в InfoErrorBoundary экрана с кнопкой «Повторить».
    let mod: any;
    try {
      mod = await loader();
    } catch {
      await new Promise((r) => setTimeout(r, 500));
      mod = await loader();
    }
    return { default: (mod as Record<string, React.ComponentType<any>>)[name] };
  });
}

const SCREEN_SOURCES = {
  pharma: () => import('./ui/screens/PharmaScreen'),
  support: () => import('./ui/screens/SupportScreen'),
  training: () => import('./ui/screens/TrainingScreen'),
  labs: () => import('./ui/screens/LabsScreen'),
  risks: () => import('./ui/screens/RiskScreen'),
  nutrition: () => import('./ui/screens/NutritionScreen'),
  marketplace: () => import('./ui/screens/MarketplaceScreen'),
  profile: () => import('./ui/screens/ProfileScreen_v2/ProfileScreen_v2'),
  articles: () => import('./ui/screens/ArticlesScreen'),
  // Самостоятельные экраны, вынесенные из профиля:
  coach: () => import('./ui/screens/CoachScreen'),
  calendar: () => import('./ui/screens/CalendarScreen'),
  notes: () => import('./ui/screens/NotesScreen'),
  journal: () => import('./ui/screens/JournalScreen'),
} as const;

type LazyTab = keyof typeof SCREEN_SOURCES;

// Один запрос чанка на экран: prefetch (hover/тап/`go`) и React.lazy делят
// один промис — дубль import() не стартует, а сбой снимает кэш для повтора.
const screenLoadCache = new Map<LazyTab, Promise<any>>();
function loadScreen(tab: LazyTab): Promise<any> {
  const hit = screenLoadCache.get(tab);
  if (hit) return hit;
  const promise = SCREEN_SOURCES[tab]().catch((err) => {
    screenLoadCache.delete(tab);
    throw err;
  });
  screenLoadCache.set(tab, promise);
  return promise;
}

const SCREEN_LOADERS = {
  pharma: () => loadScreen('pharma'),
  support: () => loadScreen('support'),
  training: () => loadScreen('training'),
  labs: () => loadScreen('labs'),
  risks: () => loadScreen('risks'),
  nutrition: () => loadScreen('nutrition'),
  marketplace: () => loadScreen('marketplace'),
  profile: () => loadScreen('profile'),
  articles: () => loadScreen('articles'),
  coach: () => loadScreen('coach'),
  calendar: () => loadScreen('calendar'),
  notes: () => loadScreen('notes'),
  journal: () => loadScreen('journal'),
} as const;

const PharmaScreen = lazyScreen(SCREEN_LOADERS.pharma, 'PharmaScreen');
const SupportScreen = lazyScreen(SCREEN_LOADERS.support, 'SupportScreen');
const TrainingScreen = lazyScreen(SCREEN_LOADERS.training, 'TrainingScreen');
const LabsScreen = lazyScreen(SCREEN_LOADERS.labs, 'LabsScreen');
const RiskScreen = lazyScreen(SCREEN_LOADERS.risks, 'RiskScreen');
const NutritionScreen = lazyScreen(SCREEN_LOADERS.nutrition, 'NutritionScreen');
const MarketplaceScreen = lazyScreen(SCREEN_LOADERS.marketplace, 'MarketplaceScreen');
const ProfileScreen_v2 = lazyScreen(SCREEN_LOADERS.profile, 'ProfileScreen_v2');
const ArticlesScreen = lazyScreen(SCREEN_LOADERS.articles, 'ArticlesScreen');
const CoachScreen = lazyScreen(SCREEN_LOADERS.coach, 'CoachScreen');
const CalendarScreen = lazyScreen(SCREEN_LOADERS.calendar, 'CalendarScreen');
const NotesScreen = lazyScreen(SCREEN_LOADERS.notes, 'NotesScreen');
const JournalScreen = lazyScreen(SCREEN_LOADERS.journal, 'JournalScreen');

/** Экран блокировки Windows-версии — отдельный desktop-only чанк (APK/iOS/web его не грузят). */
const DesktopAppLock = React.lazy(() => import('./ui/desktop/DesktopAppLock'));
/** Оболочка Windows-версии (title bar, таб-лента, сайдбар, палитра, шорткаты) — отдельный desktop-only чанк. */
const DesktopChrome = React.lazy(() => import('./ui/desktop/DesktopChrome'));
/** Рабочее пространство Windows-версии (вкладки/сплит) — отдельный desktop-only чанк. */
const DesktopWorkspaceRoot = React.lazy(() => import('./ui/desktop/DesktopWorkspaceRoot'));
/** Desktop-лендинги шести хабов (Precision Glass Workspace) — отдельный desktop-only чанк. */
const DesktopHubLanding = React.lazy(() => import('./ui/desktop/DesktopHubLanding'));

/**
 * Desktop-оболочки внутренних экранов (Bioforge Atlas 3.0, W5-31…W5-46):
 * тонкий desktop-хром (панель «К обзору» + название раздела) поверх
 * существующих легаси-экранов. Отдельные lazy-чанки — web/APK их не грузят.
 */
const DesktopTrainingWorkspace = React.lazy(() => import('./ui/desktop/screens/DesktopTrainingWorkspace'));
const DesktopNutritionWorkspace = React.lazy(() => import('./ui/desktop/screens/DesktopNutritionWorkspace'));
const DesktopLabsWorkspace = React.lazy(() => import('./ui/desktop/screens/DesktopLabsWorkspace'));
const DesktopRisksWorkspace = React.lazy(() => import('./ui/desktop/screens/DesktopRisksWorkspace'));
const DesktopPharmaWorkspace = React.lazy(() => import('./ui/desktop/screens/DesktopPharmaWorkspace'));
const DesktopSupportWorkspace = React.lazy(() => import('./ui/desktop/screens/DesktopSupportWorkspace'));
const DesktopNotesWorkspace = React.lazy(() => import('./ui/desktop/screens/DesktopNotesWorkspace'));
const DesktopCalendarWorkspace = React.lazy(() => import('./ui/desktop/screens/DesktopCalendarWorkspace'));
const DesktopJournalWorkspace = React.lazy(() => import('./ui/desktop/screens/DesktopJournalWorkspace'));
const DesktopCoachWorkspace = React.lazy(() => import('./ui/desktop/screens/DesktopCoachWorkspace'));
const DesktopArticlesWorkspace = React.lazy(() => import('./ui/desktop/screens/DesktopArticlesWorkspace'));
const DesktopMarketplaceWorkspace = React.lazy(() => import('./ui/desktop/screens/DesktopMarketplaceWorkspace'));
const DesktopProfileWorkspace = React.lazy(() => import('./ui/desktop/screens/DesktopProfileWorkspace'));
const DesktopHealthHub = React.lazy(() => import('./ui/desktop/screens/DesktopHealthHub'));

type DesktopScreenShellComponent = React.ComponentType<{
  children: React.ReactNode;
  onBackHub?: () => void;
  subTab?: string;
  onOpenRoute?: (route: WorkspaceRoute) => void;
}>;

const DESKTOP_SCREEN_SHELLS: Record<string, React.LazyExoticComponent<DesktopScreenShellComponent>> = {
  training: DesktopTrainingWorkspace,
  nutrition: DesktopNutritionWorkspace,
  labs: DesktopLabsWorkspace,
  risks: DesktopRisksWorkspace,
  pharma: DesktopPharmaWorkspace,
  support: DesktopSupportWorkspace,
  notes: DesktopNotesWorkspace,
  calendar: DesktopCalendarWorkspace,
  journal: DesktopJournalWorkspace,
  coach: DesktopCoachWorkspace,
  articles: DesktopArticlesWorkspace,
  marketplace: DesktopMarketplaceWorkspace,
  profile: DesktopProfileWorkspace,
  health: DesktopHealthHub,
};
/** Разделы с хабом-лендингом: у их внутренних экранов есть «К обзору». */
const DESKTOP_HUB_SECTIONS = new Set(['training', 'nutrition', 'labs', 'risks', 'pharma', 'support']);

const prefetchScreen = (tab: string) => {
  const loader = (SCREEN_LOADERS as Record<string, (() => Promise<any>) | undefined>)[tab];
  if (!loader) return;
  try {
    // Промис предзагрузки может отклониться (нет сети/чанк недоступен) —
    // гасим, иначе необработанный rejection роняет консоль/мониторинг.
    void loader().catch(() => {
      /* предзагрузка — необязательная оптимизация */
    });
  } catch {
    /* предзагрузка — необязательная оптимизация */
  }
};

/** Заглушка на время загрузки чанка экрана — тот же скелет, что на старте. */
const ScreenLoading = () => (
  <div className="screen-loading native-boot">
    <div className="loading-spinner" />
    <span>Загрузка...</span>
    <div className="native-boot-skeleton" aria-hidden="true">
      <div className="native-skeleton" />
      <div className="native-skeleton" />
      <div className="native-skeleton" />
    </div>
  </div>
);

/** Экран блокировки входа. Рендерится ТОЛЬКО в APK при включённом блоке. */
function NativeAppLock({ onUnlocked }: { onUnlocked: () => void }) {
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState(false);
  const unlock = async () => {
    setBusy(true);
    setFail(false);
    try {
      const ok = await authenticateWithBiometrics('Разблокировка Health Engine');
      if (ok) onUnlocked();
      else setFail(true);
    } catch {
      setFail(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      role="alertdialog"
      aria-label="Приложение заблокировано"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 5000,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 14,
        padding: 24,
        background: '#050b16',
        textAlign: 'center',
      }}
    >
      <div style={{ fontSize: 52 }}>🔒</div>
      <div style={{ fontSize: 20, fontWeight: 900, color: '#fff', letterSpacing: -0.5 }}>
        Health Engine заблокирован
      </div>
      <div style={{ fontSize: 12, color: 'rgba(226,236,255,0.65)', maxWidth: 300, lineHeight: 1.5 }}>
        Подтвердите личность отпечатком или лицом, чтобы продолжить
      </div>
      <button
        onClick={unlock}
        disabled={busy}
        style={{
          padding: '14px 28px',
          borderRadius: 16,
          border: 'none',
          cursor: 'pointer',
          fontSize: 15,
          fontWeight: 800,
          color: 'var(--accent-contrast, #0a1a08)',
          background: 'var(--accent-gradient)',
          minHeight: 52,
          minWidth: 220,
        }}
      >
        {busy ? 'Ждите…' : '🖐️ Разблокировать'}
      </button>
      {fail && <div style={{ fontSize: 12, color: '#f87171' }}>Не распознано — попробуйте ещё раз</div>}
    </div>
  );
}

type Tab =
  | 'home'
  | 'pharma'
  | 'training'
  | 'labs'
  | 'risks'
  | 'support'
  | 'nutrition'
  | 'profile'
  | 'articles'
  | 'marketplace'
  | 'coach'
  | 'calendar'
  | 'notes'
  | 'journal'
  | 'health';

const KNOWN_TABS: readonly Tab[] = [
  'home',
  'pharma',
  'training',
  'labs',
  'risks',
  'support',
  'nutrition',
  'profile',
  'articles',
  'marketplace',
  'coach',
  'calendar',
  'notes',
  'journal',
  'health',
];

/** Возврат после смены пространства: только настоящая вкладка, иначе главная. */
function restoredStart(): { tab: Tab; subTab: string | null } {
  try {
    const target = restoreScreen(KNOWN_TABS);
    if (target) return { tab: target.tab as Tab, subTab: target.subTab };
  } catch {
    /* возврат — удобство: любая ошибка = обычный старт */
  }
  return { tab: 'home', subTab: null };
}

// NavTarget — куда переходить внутри блока.
// subTab — конкретный раздел/дневник внутри блока (например, 'diary' в NutritionScreen).
interface NavTarget {
  tab: Tab;
  subTab?: string;
}

function DarkBg() {
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 0, overflow: 'hidden', pointerEvents: 'none' }}>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'radial-gradient(ellipse at 70% 50%, rgba(0,230,138,0.04) 0%, transparent 60%)',
        }}
      />
    </div>
  );
}

// Карта глубоких переходов (профиль → дневник/отчёт блока).
// Экспортирована для тестов диплинков: каждая цель кнопок профиля обязана
// указывать tab + subTab конкретного раздела, а не главную страницу блока.
export const NAV_TARGETS: Record<string, NavTarget> = {
  dashboard: { tab: 'home' },
  pharma: { tab: 'pharma' },
  support: { tab: 'support' },
  'support-calculator': { tab: 'support', subTab: 'calculator' },
  'support-women': { tab: 'support', subTab: 'women' },
  training: { tab: 'training' },
  labs: { tab: 'labs' },
  risks: { tab: 'risks' },
  nutrition: { tab: 'nutrition' },
  calendar: { tab: 'calendar' },
  // Хаб «Здоровье» (волна 17): 4 карточки-сегмента labs/risks/pharma/support.
  health: { tab: 'health' },
  profile: { tab: 'profile' },
  'add-meal': { tab: 'nutrition', subTab: 'diary' },
  notifications: { tab: 'profile', subTab: 'notifications' },
  course: { tab: 'training' },
  plan: { tab: 'training' },
  substances: { tab: 'support' },
  peptides: { tab: 'support' },
  predictive: { tab: 'home' },
  marketplace: { tab: 'marketplace' },
  articles: { tab: 'articles' },
  assistant: { tab: 'home' },
  gamification: { tab: 'home' },
  'fertility-pct': { tab: 'support' },
  'role-management': { tab: 'profile' },
  recovery: { tab: 'training' },
  wellness: { tab: 'training' },
  performance: { tab: 'pharma' },
  bloodwork: { tab: 'labs' },
  toolkit: { tab: 'training' },
  'training-tools': { tab: 'training' },

  // Дневники в других блоках — открываем конкретный sub-раздел
  'nutrition-diary': { tab: 'nutrition', subTab: 'diary' },
  'workout-log': { tab: 'training', subTab: 'diary' },
  'pharma-course': { tab: 'pharma', subTab: 'course' },
  'support-diary': { tab: 'support', subTab: 'diary' },
  symptoms: { tab: 'support', subTab: 'symptoms' },
  'labs-diary': { tab: 'labs', subTab: 'diary' },

  // Отчёты
  'training-analytics': { tab: 'training', subTab: 'analytics' },
  'pharma-reports': { tab: 'pharma', subTab: 'reports' },
  'risk-reports': { tab: 'risks', subTab: 'reports' },
  'labs-reports': { tab: 'labs', subTab: 'reports' },
  'nutrition-reports': { tab: 'nutrition', subTab: 'reports' },
  'support-reports': { tab: 'support', subTab: 'reports' },
  'custom-report': { tab: 'profile', subTab: 'custom-report' },
  'profile-reports': { tab: 'profile', subTab: 'reports' },
  // Самостоятельные экраны (вынесены из профиля): тренер, календарь, заметки, журнал
  coach: { tab: 'coach' },
  'coach-mode': { tab: 'coach' },
  notes: { tab: 'notes' },
  planner: { tab: 'calendar' },
  'athlete-log': { tab: 'journal' },
  'coach-log': { tab: 'journal' },

  // Встроенные дневники — открываем профильный дневник
  'profile-diary-sleep': { tab: 'profile', subTab: 'sleep' },
  'profile-diary-bp': { tab: 'profile', subTab: 'bp' },
  'profile-diary-weight': { tab: 'profile', subTab: 'weight' },
  'profile-diary-measurements': { tab: 'profile', subTab: 'measurements' },
  'profile-diary-injection': { tab: 'profile', subTab: 'injection' },
  'profile-diary-cardio': { tab: 'profile', subTab: 'cardio' },
  'profile-diary-health': { tab: 'profile', subTab: 'health' },

  // Вкладки профиля и разделы настроек/отчётов.
  // `settings-*` открывают вкладку «Настройки» сразу на нужном аккордеоне
  // (ProfileScreen_v2 → initialSection), поэтому ведут в конкретный раздел.
  'profile-hero': { tab: 'profile' },
  'profile-user': { tab: 'profile', subTab: 'user' },
  'profile-diaries': { tab: 'profile', subTab: 'diaries' },
  'profile-settings': { tab: 'profile', subTab: 'settings' },
  'profile-settings-notifications': { tab: 'profile', subTab: 'notifications' },
  'profile-settings-system': { tab: 'profile', subTab: 'settings-system' },
  'profile-settings-export': { tab: 'profile', subTab: 'settings-export' },
  'profile-settings-reset': { tab: 'profile', subTab: 'settings-reset' },
  'profile-settings-apk': { tab: 'profile', subTab: 'settings-apk' },
  'profile-settings-sync': { tab: 'profile', subTab: 'settings-sync' },
  'profile-reports-archive': { tab: 'profile', subTab: 'archive' },
  'profile-reports-custom': { tab: 'profile', subTab: 'custom-report' },
};

/**
 * Динамические deep-link цели из поиска профиля (NAV_TARGETS остаётся
 * статической картой):
 *  • `note:<encodeURIComponent(noteId)>` → вкладка «Заметки», subTab = сама строка;
 *  • `task:<YYYY-MM-DD>:<encodeURIComponent(taskId)>` → «Календарь», subTab = сама строка.
 * Разбор/валидацию subtab делают экраны (NotesScreen / CalendarScreen).
 */
export function resolveNavTarget(screen: string): NavTarget {
  if (screen.startsWith('note:')) return { tab: 'notes', subTab: screen };
  if (screen.startsWith('task:')) return { tab: 'calendar', subTab: screen };
  return NAV_TARGETS[screen] || { tab: 'home' };
}

/**
 * Точка старта читается ОДИН раз при загрузке модуля, а не в инициализаторе
 * состояния: в dev-StrictMode инициализатор вызывается дважды, а `takeSpaceReturn`
 * забирает запись одноразово — второй вызов вернул бы главную и возврат
 * «сломался» бы только в разработке.
 */
const BOOT_START = restoredStart();

/**
 * Skip-link desktop-оболочки: первый фокусируемый элемент в DOM. Живёт до
 * <main>, потому что DesktopChrome (title bar/лента/сайдбар) рендерится после
 * контента — иначе Tab начинал обход с контента, а не с «К содержимому».
 */
function DesktopSkipLink() {
  const locale = useLocale();
  return (
    <a className="d-skip-link" href="#d-workspace">
      {locale === 'en' ? 'Skip to content' : 'К содержимому'}
    </a>
  );
}

/**
 * Переключатель языка EN/RU в правом верхнем углу. Отдельный компонент с
 * useLocale(): подпись/подсказка обновляются сразу при setLocale(), не
 * перерисовывая всё дерево App.
 */
function LocaleToggle() {
  const locale = useLocale();
  return (
    <button
      onClick={() => setLocale(locale === 'ru' ? 'en' : 'ru')}
      style={{
        padding: '6px 10px',
        borderRadius: 20,
        fontSize: 11,
        fontWeight: 600,
        background: 'var(--locale-toggle-bg, rgba(96,165,250,0.12))',
        border: '1px solid var(--locale-toggle-bd, rgba(96,165,250,0.25))',
        color: 'var(--locale-toggle-fg, #60a5fa)',
        cursor: 'pointer',
        backdropFilter: 'blur(8px)',
        whiteSpace: 'nowrap',
      }}
      title={locale === 'ru' ? 'Switch to English' : 'Переключить на русский'}
    >
      {locale === 'ru' ? 'EN' : 'RU'}
    </button>
  );
}

export default function App() {
  // Windows desktop: стартовый маршрут берём из восстановленного рабочего
  // пространства (he_desktop_workspace_v1); web/APK — прежний BOOT_START.
  const readDesktopBoot = (): { tab: Tab; subTab: string | null } | null => {
    if (!isDesktopApp()) return null;
    const state = getWorkspaceState();
    const active = getActiveTab(state, state.activePane);
    if (!active || !isWorkspaceSection(active.route.tab)) return null;
    return { tab: active.route.tab as Tab, subTab: active.route.subTab ?? null };
  };
  const [tab, setTab] = useState<Tab>(() => readDesktopBoot()?.tab ?? BOOT_START.tab);
  const [subTab, setSubTab] = useState<string | null>(() => {
    const boot = readDesktopBoot();
    return boot ? boot.subTab : BOOT_START.subTab;
  });
  // Оверлеи оболочки (не Windows-десктоп): палитра команд и Quick Sheet «＋».
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const [screenKey, setScreenKey] = useState(0);
  // Блокировка входа: APK — биометрия (he_biometry_*), Windows — PIN/Hello
  // (he_desktop_lock_v1). На desktop стартовое состояние считается синхронно
  // до первого кадра, чтобы содержимое не мелькало до появления оверлея.
  const [appLocked, setAppLocked] = useState(() => {
    try {
      return isDesktopApp() && isDesktopLockEnabled();
    } catch {
      return false;
    }
  });
  // Живые бейджи дока/рейла/аватара: web/TG/APK. Windows-десктоп не трогаем:
  // как и до волны 17 (эффект был APK-only), DesktopChrome получает пустой
  // navBadges — его собственные бейджи вне рамок этой волны.
  const [navBadges, setNavBadges] = useState<Record<string, string>>({});
  useEffect(() => {
    if (isDesktopApp()) return;
    const refresh = () => {
      try {
        setNavBadges(getNavBadges());
      } catch {
        /* ignore */
      }
    };
    refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [tab, screenKey]);
  // touchRef removed
  const mainRef = useRef<HTMLElement>(null);
  // Токен отложенного открытия режима тренировки (training-open-tab из
  // палитры): новый переход отменяет старый опрос ожидания монтажа экрана.
  const trainingOpenSeqRef = useRef(0);
  // Windows desktop: рабочее пространство (вкладки, сплит, история на вкладку).
  // Модульный store — единственный источник правды для desktop-навигации;
  // активный маршрут зеркалится в tab/subTab, чтобы существующие эффекты App
  // (deep links, баннеры, бейджи) работали без изменений.
  const isDesktop = isDesktopApp();
  const workspace = useDesktopWorkspace();
  const workspaceActiveTab = isDesktop ? getActiveTab(workspace, workspace.activePane) : null;
  const workspaceSyncRef = useRef('');
  useEffect(() => {
    if (!isDesktop) return;
    initDesktopWorkspaceFromStorage();
  }, [isDesktop]);
  useEffect(() => {
    if (!isDesktop || !workspaceActiveTab) return;
    const marker = `${workspaceActiveTab.id}|${workspaceActiveTab.route.tab}|${workspaceActiveTab.route.subTab ?? ''}|${workspaceActiveTab.nonce}`;
    if (workspaceSyncRef.current === marker) return;
    workspaceSyncRef.current = marker;
    const nextTab = (isWorkspaceSection(workspaceActiveTab.route.tab) ? workspaceActiveTab.route.tab : 'home') as Tab;
    const nextSub = workspaceActiveTab.route.subTab ?? null;
    setTab((prev) => (prev === nextTab ? prev : nextTab));
    setSubTab((prev) => (prev === nextSub ? prev : nextSub));
    setScreenKey((k) => k + 1);
  }, [isDesktop, workspaceActiveTab]);

  // App сообщает модулю возврата, где он: в момент перезагрузки (смена
  // пространства) этот экран станет точкой возврата.
  useEffect(() => {
    rememberScreen(tab, subTab);
  }, [tab, subTab]);

  useEffect(() => {
    registry.init().then(() => setInitialized(true));
  }, []);

  // Напоминания о заметках/задачах: на web/TG таймеры живут в памяти и
  // пропадают после перезагрузки — пересобираем расписание на старте и при
  // возврате в приложение (в APK пересборка идемпотентна по id).
  useEffect(() => {
    if (!initialized) return;
    let cleanup: (() => void) | undefined;
    let alive = true;
    void import('./core/notifications')
      .then((m) => {
        const init = (m as unknown as { initDueNotificationsSync?: () => void | (() => void) })
          .initDueNotificationsSync;
        if (!alive || typeof init !== 'function') return;
        const off = init();
        if (typeof off === 'function') cleanup = off;
      })
      .catch(() => {
        /* напоминания — необязательный слой */
      });
    return () => {
      alive = false;
      if (cleanup) cleanup();
    };
  }, [initialized]);

  // АПК: ассеты локальные — в простое прогреваем чанки экранов, чтобы
  // переключение вкладок не показывало «Загрузка...». В веб/TG не греем
  // (не тянем мегабайты на мобильном трафике) — там предзагрузка по
  // наведению/тапу на вкладку.
  useEffect(() => {
    if (!initialized || !isNativeApp()) return;
    // Самое тяжёлое (каталог БАДов 2.7 МБ, питание 2.5 МБ) в простое не
    // разбираем: исполнение такого чанка на слабом телефоне — это рывок на
    // секунды посреди чужой вкладки. Они грузятся по тапу (там ожидание
    // пользователь ждёт осознанно). «Тренинг» после сплита — 106 КБ, его греем.
    const skip: LazyTab[] = ['support', 'nutrition'];
    const order = (Object.keys(SCREEN_LOADERS) as LazyTab[]).filter((t) => t !== tab && skip.indexOf(t) < 0);
    let i = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      const next = order[i++];
      if (!next) return;
      prefetchScreen(next);
      timer = setTimeout(tick, 500);
    };
    timer = setTimeout(tick, 1200);
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [initialized, tab]);

  useEffect(() => {
    if (isDesktopApp()) {
      let alive = true;
      const check = () => {
        try {
          if (alive) setAppLocked(isDesktopLockEnabled());
        } catch {
          /* без блокировки при любой ошибке */
        }
      };
      const lockIfEnabled = () => {
        try {
          if (alive && isDesktopLockEnabled()) setAppLocked(true);
        } catch {
          /* без блокировки при любой ошибке */
        }
      };
      // Проверка на монтировании, при возврате в окно после сворачивания и
      // после скрытия/показа окна из main-процесса (visibilitychange в Electron
      // с backgroundThrottling:false не срабатывает).
      check();
      const onVis = () => {
        if (document.visibilityState === 'visible') check();
      };
      const offWindowVisibility = desktopOnWindowVisibility((state) => {
        if (state === 'visible') check();
      });
      // Блокировка Windows / сон системы и пункт меню/трея «Заблокировать».
      const offSystemLock = desktopOnSystemLock(lockIfEnabled);
      const offLockNow = desktopOnLockNow(lockIfEnabled);
      // Автоблокировка по бездействию Windows (powerMonitor.getSystemIdleTime).
      let idleBusy = false;
      const idleTimer = window.setInterval(() => {
        if (idleBusy) return;
        idleBusy = true;
        void (async () => {
          try {
            const settings = loadDesktopLock();
            if (!settings.enabled) return;
            const idleSeconds = await desktopGetIdleSeconds();
            if (idleSeconds !== null && isDesktopAutoLockDue(settings, idleSeconds)) {
              if (alive) setAppLocked(true);
            }
          } catch {
            /* бездействие недоступно — остаются блокировка при скрытии и старте */
          } finally {
            idleBusy = false;
          }
        })();
      }, 15000);
      document.addEventListener('visibilitychange', onVis);
      return () => {
        alive = false;
        window.clearInterval(idleTimer);
        offWindowVisibility();
        offSystemLock();
        offLockNow();
        document.removeEventListener('visibilitychange', onVis);
      };
    }
    if (!isNativeApp()) return;
    let alive = true;
    const check = async () => {
      try {
        if (localStorage.getItem('he_biometry_lock') !== '1') return;
        if (localStorage.getItem('he_biometry_enabled') !== '1') return;
        if (!(await isBiometricAvailable())) return;
        if (alive) setAppLocked(true);
      } catch {
        /* без блокировки при любой ошибке */
      }
    };
    void check();
    const onVis = () => {
      if (document.visibilityState === 'visible') void check();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  useEffect(() => {
    try {
      const tg = (window as any).Telegram?.WebApp;
      if (tg) {
        if (typeof tg.expand === 'function') tg.expand();
        if (typeof tg.enableClosingConfirmation === 'function') tg.enableClosingConfirmation();
        document.documentElement.style.setProperty('--tg-safe-top', (tg.safeAreaInsetTop || 0) + 'px');
        document.documentElement.style.setProperty('--tg-safe-bottom', (tg.safeAreaInsetBottom || 0) + 'px');
        if (tg.colorScheme === 'dark') {
          document.documentElement.style.setProperty('--tg-bg', tg.themeParams.bg_color || '#050508');
          document.documentElement.style.setProperty('--tg-text', tg.themeParams.text_color || '#e8e8f0');
        }
      }
    } catch (e) {
      console.warn('[App] TG viewport init failed:', e);
    }
  }, []);

  // Telegram back button integration
  useEffect(() => {
    try {
      const tg = (window as any).Telegram?.WebApp;
      if (tg?.BackButton) {
        if (typeof tg.BackButton.show === 'function') tg.BackButton.show();
        const handler = () => {
          // Сначала закрываем верхний слой (диалог/редактор/вкладка профиля) —
          // так же, как системная кнопка «назад» Android.
          if (runBackInterceptors()) return;
          const cur = tabRef.current;
          if (cur !== 'home') {
            const isTool = cur === 'coach' || cur === 'calendar' || cur === 'notes' || cur === 'journal';
            const back = prevTabRef.current;
            goRef.current(isTool && back && back !== cur ? back : 'home');
          } else if (typeof tg.close === 'function') {
            tg.close();
          }
        };
        if (typeof tg.BackButton.onClick === 'function') tg.BackButton.onClick(handler);
        return () => {
          try {
            if (typeof tg.BackButton.offClick === 'function') tg.BackButton.offClick(handler);
          } catch {}
        };
      }
    } catch (e) {
      console.warn('[App] BackButton init failed:', e);
    }
  }, []);

  // Native APK: системная кнопка «назад» Android.
  // В Telegram Mini App эта ветка не выполняется — там свой BackButton выше.
  // Подписка ОДНА (по initialized), текущий таб читается через ref:
  // раньше эффект зависел от [tab] и переподписывался при каждой смене вкладки,
  // а off назначался асинхронно — при быстрых переходах старые слушатели
  // не успевали сняться и дублировали setTab('home') (лишний «вылет назад»).
  const tabRef = useRef(tab);
  tabRef.current = tab;
  useEffect(() => {
    if (!isNativeApp() || !initialized) return;
    let off: (() => void) | undefined;
    let cancelled = false;
    void setupNativeBackButton(() => {
      if (tabRef.current !== 'home') {
        setTab('home');
        return true;
      }
      return false; // на главной — свернуть приложение штатно
    }).then((fn) => {
      if (cancelled) {
        try {
          fn();
        } catch {
          /* ignore */
        }
        return;
      }
      off = fn;
    });
    return () => {
      cancelled = true;
      try {
        off?.();
      } catch {
        /* ignore */
      }
    };
  }, [initialized]);

  // Предыдущая вкладка — для кнопки «назад» на самостоятельных экранах
  // (Календарь, Заметки, Журнал, Режим тренера).
  const prevTabRef = useRef<Tab>('home');

  const go = useCallback(
    (t: Tab, st: string | null = null, opts?: { fromHistory?: boolean; title?: string; newTab?: boolean }) => {
      // Чанк экрана тянем заранее: к моменту рендера он уже в памяти.
      prefetchScreen(t);
      trainingOpenSeqRef.current += 1;
      if (tab !== t) prevTabRef.current = tab;
      // Нижний дашборд: тап по разделу без subTab — всегда возврат на главную
      // раздела. SupportScreen персистит позицию в he_sup_nav_v1 и при ремаунте
      // восстанавливает глубокий каталог — чистим ключ, иначе кнопка «БАДы»
      // никогда не возвращает на hero.
      if (t === 'support' && st == null) {
        try {
          localStorage.removeItem('he_sup_nav_v1');
        } catch {
          /* ignore */
        }
      }
      // Ушли с тренировки, не открыв «Лабораторию упражнений» (отменённый deep-link
      // из палитры): pendingV2Id не должен «выстрелить» при следующем входе в неё.
      if (t !== 'training') {
        try {
          const raw = localStorage.getItem('he_exercise_lab_v1');
          if (raw) {
            const parsed: unknown = JSON.parse(raw);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              const obj = parsed as Record<string, unknown>;
              if (obj.pendingV2Id !== undefined) {
                delete obj.pendingV2Id;
                localStorage.setItem('he_exercise_lab_v1', JSON.stringify(obj));
              }
            }
          }
        } catch {
          /* ignore */
        }
      }
      // Windows desktop: переход идёт в рабочее пространство. Из корневых
      // вкладок (Главная/Старт) открывается/фокусируется singleton-вкладка
      // раздела, из остальных — навигация внутри текущей вкладки (её история).
      if (isDesktopApp()) {
        const section = (isWorkspaceSection(t) ? t : 'home') as WorkspaceRoute['tab'];
        const route: WorkspaceRoute = { tab: section, subTab: st };
        const state = getWorkspaceState();
        if (opts?.newTab) {
          workspaceActions.openRoute(route, { newTab: true, title: opts.title, pane: state.activePane });
        } else {
          const active = getActiveTab(state, state.activePane);
          const fromRoot = !active || active.route.tab === 'home' || active.route.tab === 'start';
          if (fromRoot) workspaceActions.openRoute(route, { pane: state.activePane });
          else workspaceActions.navigateActive(route, { title: opts?.title });
        }
        setPaletteOpen(false);
        setQuickOpen(false);
        rememberNav(t);
        if (mainRef.current) mainRef.current.scrollTop = 0;
        window.scrollTo(0, 0);
        return;
      }
      // Тактильный отклик — ТОЛЬКО APK. В Telegram ветка не выполняется вообще.
      if (isNativeApp() && tab !== t) {
        try {
          void haptics('light');
        } catch {
          /* ignore */
        }
      }
      // Повторный переход в тот же экран (в т.ч. из профиля в уже открытый блок)
      // тоже пересобирает экран: screenKey в key гарантирует remount и отработку
      // initialSubTab (дневник/отчёт откроются сразу, а не останутся на hero).
      if (tab === t) {
        setScreenKey((k) => k + 1);
      } else {
        setTab(t);
      }
      setSubTab(st);
      // Переход закрывает оверлеи оболочки и запоминается для палитры команд.
      setPaletteOpen(false);
      setQuickOpen(false);
      rememberNav(t);
      if (mainRef.current) mainRef.current.scrollTop = 0;
      window.scrollTo(0, 0);
    },
    [tab],
  );
  const goRef = useRef(go);
  goRef.current = go;

  // Windows desktop: раздел-уровень (сайдбар, палитра, deep link) открывает
  // или фокусирует singleton-вкладку раздела (без дублей), а не подменяет
  // текущую вкладку. web/APK — обычный go().
  const openSection = useCallback(
    (t: Tab, st: string | null = null) => {
      prefetchScreen(t);
      if (!isDesktopApp()) {
        go(t, st);
        return;
      }
      if (t === 'support' && st == null) {
        try {
          localStorage.removeItem('he_sup_nav_v1');
        } catch {
          /* ignore */
        }
      }
      const section = (isWorkspaceSection(t) ? t : 'home') as WorkspaceRoute['tab'];
      workspaceActions.openRoute({ tab: section, subTab: st }, { pane: getWorkspaceState().activePane });
      setPaletteOpen(false);
      setQuickOpen(false);
      rememberNav(t);
      if (mainRef.current) mainRef.current.scrollTop = 0;
      window.scrollTo(0, 0);
    },
    [go],
  );

  // Свайпы между вкладками — ТОЛЬКО APK (порядок SWIPE_ORDER: Сегодня ·
  // Тренировка · Здоровье · Питание, с анимацией). В Telegram ветка не монтируется.
  const [slideDir, setSlideDir] = useState<'left' | 'right' | null>(null);
  useEffect(() => {
    if (!slideDir) return;
    const t = window.setTimeout(() => setSlideDir(null), 380);
    return () => window.clearTimeout(t);
  }, [slideDir, tab, screenKey]);
  const swipeTo = (dir: 'left' | 'right') => {
    const next = nextSwipeTab(tab, dir);
    if (!next || next === tab) return;
    setSlideDir(dir);
    go(next as Tab);
  };
  useSwipeTabs(mainRef, isNativeApp() && !appLocked && initialized, {
    onSwipeLeft: () => swipeTo('left'),
    onSwipeRight: () => swipeTo('right'),
  });

  // Назад с самостоятельного экрана: на desktop — история активной вкладки,
  // на web/APK — возврат на вкладку, откуда пришли.
  const goBack = useCallback(() => {
    if (isDesktopApp()) {
      workspaceActions.backActive();
      return;
    }
    const back = prevTabRef.current;
    go(back && back !== tab ? back : 'home');
  }, [go, tab]);

  // handleNavigate: каждая цель указывает tab + subTab (конкретный дневник/отчёт).
  // subTab пробрасывается в конкретный экран через props. openSection=true —
  // переход уровня раздела (сайдбар/палитра): на desktop открывает/фокусирует
  // singleton-вкладку раздела.
  const handleNavigate = useCallback(
    (screen: string, options?: { openSection?: boolean }) => {
      const navigate = options?.openSection ? openSection : go;
      if (screen === 'training:runtime') {
        navigate('training', 'runtime');
        return;
      }
      if (screen === 'training:results') {
        // Тап по W2/W3/W4: «Итоги»/лист упражнения дневника (период/упражнение
        // уже лежат в sessionStorage one-shot ключами).
        navigate('training', 'results');
        return;
      }
      if (screen === 'add-meal') {
        // «Записать приём пищи»: открываем дневник питания сразу на вкладке
        // «Добавить». Флаг переживает поздний монтаж ленивого экрана.
        try {
          sessionStorage.setItem('he:nut-open', 'add');
        } catch {
          /* приватный режим */
        }
      }
      const target = resolveNavTarget(screen);
      navigate(target.tab, target.subTab ?? null);
    },
    [go, openSection],
  );
  // Стабильная ссылка для applyWidgetLaunch: эффекты (нативный виджет и
  // desktop deep-link) не должны пересоздаваться при смене вкладки — иначе
  // потреблённый запуск мог бы потеряться между сменой tab и isAlive().
  const handleNavigateRef = useRef(handleNavigate);
  handleNavigateRef.current = handleNavigate;
  const openSectionRef = useRef(openSection);
  openSectionRef.current = openSection;
  // Deep links на desktop открывают/фокусируют вкладку раздела (openSection),
  // на Android — обычная навигация внутри текущей вкладки (go).
  const launchGoRef = useRef((t: Tab, st: string | null = null) => {
    if (isDesktopApp()) openSectionRef.current(t, st);
    else goRef.current(t, st);
  });
  const launchNavigateRef = useRef((screen: string) => {
    if (isDesktopApp()) handleNavigateRef.current(screen, { openSection: true });
    else handleNavigateRef.current(screen);
  });

  // ── Оболочка UI-W1: Quick Sheet («＋») и Command Palette (⌘K/Ctrl+K/«/») ──
  /** Тактильный отклик оболочки — ТОЛЬКО APK (как было у NativeFab). */
  const shellHaptic = useCallback((kind: 'light' | 'medium' = 'light') => {
    if (!isNativeApp()) return;
    try {
      void haptics(kind);
    } catch {
      /* ignore */
    }
  }, []);

  const openQuick = useCallback(() => {
    shellHaptic('light');
    setPaletteOpen(false);
    setQuickOpen(true);
  }, [shellHaptic]);

  const openPalette = useCallback(() => {
    shellHaptic('light');
    setQuickOpen(false);
    setPaletteOpen(true);
  }, [shellHaptic]);

  // Глобальный хоткей палитры. В полях ввода и на Windows-десктопе (там своя
  // палитра DesktopChrome) не перехватываем.
  useEffect(() => {
    if (!initialized || appLocked || isDesktopApp()) return;
    const onKey = (e: KeyboardEvent) => {
      try {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName;
        const typing =
          !!target && (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable);
        const key = (e.key || '').toLowerCase();
        if ((e.metaKey || e.ctrlKey) && !e.altKey && key === 'k') {
          e.preventDefault();
          setQuickOpen(false);
          setPaletteOpen((v) => !v);
          return;
        }
        if (key === '/' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
          e.preventDefault();
          setQuickOpen(false);
          setPaletteOpen(true);
        }
      } catch {
        /* ignore */
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [initialized, appLocked]);

  /** Быстрые действия Quick Sheet: еда, вода +250, тренировка, замер, заметка, событие. */
  const runQuickAction = useCallback(
    (quick: QuickActionId) => {
      shellHaptic('medium');
      setQuickOpen(false);
      if (quick === 'meal') {
        handleNavigateRef.current('add-meal');
        return;
      }
      if (quick === 'water') {
        void logQuickWater();
        return;
      }
      if (quick === 'workout') {
        goRef.current('training', 'diary');
        return;
      }
      if (quick === 'measure') {
        handleNavigateRef.current('profile-diary-measurements');
        return;
      }
      if (quick === 'note') {
        goRef.current('notes');
        return;
      }
      if (quick === 'event') {
        goRef.current('calendar');
      }
    },
    [shellHaptic],
  );

  /**
   * Открыть вкладку/режим модуля тренировок через штатное событие
   * `training-open-tab`. TrainingScreen монтируется лениво (Suspense-чанк),
   * поэтому после `go('training')` ждём появления его DOM (до ~4 с) и только
   * потом шлём событие; если модуль уже открыт — отправляем сразу.
   */
  const openTrainingEvent = useCallback((detail: string) => {
    const dispatchNow = () => {
      try {
        dispatchTrainingOpenTab(detail);
      } catch {
        /* ignore */
      }
    };
    if (tabRef.current === 'training' && document.querySelector('.training-screen')) {
      // Уже в модуле тренировок — событие обработает смонтированный экран.
      trainingOpenSeqRef.current += 1;
      dispatchNow();
      return;
    }
    if (tabRef.current !== 'training') goRef.current('training');
    // go() уже увеличил счётчик; фиксируем актуальный токен: любой следующий
    // переход (go) или новый вызов палитры отменит этот опрос.
    const seq = ++trainingOpenSeqRef.current;
    let tries = 0;
    const ping = () => {
      if (seq !== trainingOpenSeqRef.current || tabRef.current !== 'training') return;
      if (document.querySelector('.training-screen')) {
        window.setTimeout(() => {
          if (seq === trainingOpenSeqRef.current && tabRef.current === 'training') dispatchNow();
        }, 0);
        return;
      }
      tries += 1;
      if (tries < 50) window.setTimeout(ping, 80);
    };
    window.setTimeout(ping, 60);
  }, []);

  // S-03: мост «открыть студию/режим тренировки» из других экранов (например, «Питание» →
  // студия «Восстановление»): экран шлёт he-open-training-tab, App открывает модуль
  // тренировок и присылает training-open-tab после монтирования TrainingScreen.
  useEffect(() => {
    const onRequest = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (typeof detail === 'string' && detail.length > 0) openTrainingEvent(detail);
    };
    window.addEventListener(TRAINING_STUDIO_REQUEST_EVENT, onRequest);
    return () => window.removeEventListener(TRAINING_STUDIO_REQUEST_EVENT, onRequest);
  }, [openTrainingEvent]);

  // S-03: переход на канонический экран из вложенных компонентов (например карточка «Риски и
  // индексы» в лаборатории → RiskScreen в хабе «Здоровье»). Слушаем window-событие he-open-screen.
  useEffect(() => {
    const onNav = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (typeof detail === 'string' && detail.length > 0) handleNavigateRef.current(detail);
    };
    window.addEventListener('he-open-screen', onNav);
    return () => window.removeEventListener('he-open-screen', onNav);
  }, []);

  /** Выбор в Command Palette: вкладка · студия-событие · упражнение · быстрое действие. */
  const runPaletteAction = useCallback(
    (action: PaletteAction) => {
      setPaletteOpen(false);
      if (action.kind === 'tab') {
        if (action.tab === 'training' && action.subTab) goRef.current('training', action.subTab);
        else goRef.current(action.tab as Tab);
        return;
      }
      if (action.kind === 'quick') {
        runQuickAction(action.quick);
        return;
      }
      if (action.kind === 'training-event') {
        openTrainingEvent(action.detail);
        return;
      }
      if (action.kind === 'exercise') {
        // «Лаборатория упражнений» читает he_exercise_lab_v1 при монтировании
        // (ExerciseLabMerged): selectedId — id её каталога; для упражнений v2 без
        // пары в лаборатории кладём pendingV2Id — экран сам откроет «Своё
        // упражнение» с заполненными полями (как handleUseV2Exercise).
        try {
          let current: Record<string, unknown> = {};
          try {
            const raw = localStorage.getItem('he_exercise_lab_v1');
            const parsed: unknown = raw ? JSON.parse(raw) : null;
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              current = parsed as Record<string, unknown>;
            }
          } catch {
            /* битый ключ перезапишем валидным объектом */
          }
          const next: Record<string, unknown> = { ...current };
          if (action.legacyId) {
            next.selectedId = action.legacyId;
            delete next.pendingV2Id;
          } else {
            next.pendingV2Id = action.id;
          }
          localStorage.setItem('he_exercise_lab_v1', JSON.stringify(next));
        } catch {
          /* приватный режим / квота: откроем лабораторию без предвыбора */
        }
        goRef.current('training', 'exercise_lab');
      }
    },
    [runQuickAction, openTrainingEvent],
  );

  // Назад в ContextBar: сегменты хаба «Здоровье» → сам хаб, вкладки-инструменты → goBack.
  const shellBack = isHealthTab(tab) && tab !== 'health' ? () => go('health') : isToolTab(tab) ? goBack : undefined;

  // APK: виджеты должны получать свежие данные при любом возврате в приложение,
  // а не только когда открыта Главная. Иначе тап по виджету «просто открывает
  // приложение» со старым/пустым снапшотом. Синк — фоновый, без блокировки UI.
  useEffect(() => {
    if (!isNativeApp()) return;
    let alive = true;
    let lastAt = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let offNutrition: (() => void) | undefined;
    let queueSizeOf: (() => Promise<number>) | null = null;
    let queuePoll: number | undefined;
    const push = () => {
      if (!alive) return;
      lastAt = Date.now();
      void import('./ui/native/widget-sync')
        .then((m) => m.syncAllWidgets())
        .catch(() => {
          /* виджеты — необязательный слой */
        });
    };
    const sync = () => {
      // focus + visibilitychange часто приходят парой — не дублируем работу.
      if (Date.now() - lastAt < 8000) return;
      push();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        if (timer) clearTimeout(timer);
        // Даём WebView восстановиться после фона, затем отдаём данные.
        timer = setTimeout(sync, 350);
        return;
      }
      // Уходим на рабочий стол — виджет должен показывать то, что только что
      // записали в приложении, а не цифры прошлого синка.
      if (Date.now() - lastAt > 1500) push();
    };
    timer = setTimeout(sync, 1200);
    // Правки дневника/плана пере-пушим сразу (с дебаунсом) — числа на столе
    // совпадают с приложением без ожидания сворачивания.
    void import('./ui/native/widget-sync')
      .then((m) => {
        if (!alive) return;
        offNutrition = m.watchNutritionForWidgets();
      })
      .catch(() => {
        /* виджеты — необязательный слой */
      });
    void import('./core/widget-bridge')
      .then((m) => {
        queueSizeOf = m.queueWidgetSize;
      })
      .catch(() => {
        /* виджеты — необязательный слой */
      });
    // Действия из шторки уведомлений (✓ подход, пауза, ±15 отдыха) не меняют
    // видимость WebView: приложение остаётся поверх, а очередь ждёт синка.
    // Лёгкий опрос размера очереди (без чтения снимков) дренит её за ≤3 с.
    queuePoll = window.setInterval(() => {
      if (!alive || document.visibilityState !== 'visible' || !queueSizeOf) return;
      void queueSizeOf()
        .then((n) => {
          if (alive && n > 0) push();
        })
        .catch(() => {
          /* виджеты — необязательный слой */
        });
    }, 3000);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      if (queuePoll !== undefined) window.clearInterval(queuePoll);
      if (offNutrition) offNutrition();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, []);

  // Применить one-shot запуск (тап по виджету APK или deep-link Windows):
  // обе платформы открывают одни и те же экраны. Вынесено из эффекта, чтобы
  // нативный опрос и desktop-события использовали одну и ту же логику.
  const applyWidgetLaunch = useCallback(async (launch: WidgetLaunchInput, isAlive: () => boolean = () => true) => {
    try {
      if (!launch || launch.target === 'home' || !isAlive()) return;
      const { writePlanDaySelection, todayPlanDate } = await import('./core/plan-day-selection');
      if (!isAlive()) return;
      const target = launch.target;
      // Строка виджета несёт день/упражнение: фиксируем день до открытия
      // проведения, иначе плеер откроется на дне из старого выбора.
      if (launch.dayIndex >= 0) writePlanDaySelection(todayPlanDate(), launch.dayIndex);
      const isPlayerTarget = target === 'training' || target === 'training_run' || target === 'training_quick';
      if (isPlayerTarget) {
        try {
          if (launch.exercise) sessionStorage.setItem('he:focus-exercise', launch.exercise);
          else sessionStorage.removeItem('he:focus-exercise');
        } catch {
          /* sessionStorage недоступен — фокус упражнения необязателен */
        }
        if (launch.exercise) {
          // Плеер мог уже быть в main: повторный сигнал обработает открытый экран.
          window.setTimeout(() => window.dispatchEvent(new Event('he-workout-focus-exercise')), 900);
        }
      }
      if (target === 'training_summary' || target === 'training_exercise') {
        // W2/W3 → «Итоги» дневника на периоде виджета; W4 → лист выбранного
        // упражнения поверх «Итогов». Ключи одноразовые, с TTL 2 мин (см.
        // widget-deep-link); пустое упражнение снимает старый лист.
        if (target === 'training_summary') {
          storeSummaryPeriodDeepLink(launch.summaryPeriod || 'week');
        } else {
          storeExerciseSheetDeepLink(launch.exercise);
        }
        launchGoRef.current('training', 'results');
        return;
      }
      if (target === 'training_run' || target === 'training_quick') {
        // Флаги переживают remount ленивого TrainingScreen: он сразу откроет
        // проведение, а SessionPlayer сам подхватит живую сессию (main/focus).
        try {
          sessionStorage.setItem('he:open-workout-once', '1');
          sessionStorage.setItem('he:auto-resume-live', '1');
        } catch {
          /* приватный режим */
        }
        if (target === 'training_run') {
          // Сначала применяем нативные действия очереди (✓/отмена/отдых),
          // затем открываем проведение — иначе откроем сессию без подхода.
          void import('./ui/native/widget-sync')
            .then((m) => m.syncAllWidgets())
            .catch(() => {
              /* виджеты — необязательный слой */
            });
        }
        if (target === 'training_quick') {
          // «+ Сет» с виджета «Тренировка»: намерение переживает медленный
          // холодный старт (sessionStorage), событие ниже — только будильник
          // для уже смонтированного плеера. Метка — до навигации: плеер мог
          // смонтироваться и подписаться раньше таймера.
          markPendingQuickSet();
        }
        launchGoRef.current('training', 'runtime');
        window.dispatchEvent(new CustomEvent('training-open-tab', { detail: 'runtime' }));
        if (target === 'training_quick') {
          window.setTimeout(() => {
            if (!isAlive()) return;
            // Плеер уже забрал отложенное намерение — второй раз не шлём,
            // иначе один тап «+ Сет» записал бы два подхода.
            if (!hasPendingQuickSet()) return;
            window.dispatchEvent(new Event('he-workout-quick-set'));
          }, 700);
        }
        return;
      }
      if (
        target === 'nutrition_scan' ||
        target === 'nutrition_photo' ||
        target === 'nutrition_add' ||
        target === 'nutrition_card_import'
      ) {
        // Скан штрихкода, фото этикетки, «Добавить еду» и импорт карточки из
        // системного «Поделиться» живут в WebView-движках: ведём в «Питание» и
        // просим экран сразу открыть нужный сценарий. Флаг в sessionStorage
        // переживает поздний монтаж ленивого экрана.
        let nutOpen = 'scan';
        if (target === 'nutrition_photo') nutOpen = 'photo';
        else if (target === 'nutrition_add' || target === 'nutrition_card_import') nutOpen = 'add';
        try {
          sessionStorage.setItem('he:nut-open', nutOpen);
          if (target === 'nutrition_card_import') sessionStorage.setItem('he:card-share-pending', '1');
        } catch {
          /* приватный режим */
        }
        launchNavigateRef.current('nutrition');
        window.setTimeout(() => {
          if (!isAlive()) return;
          window.dispatchEvent(new Event('he-nutrition-open'));
          // Карточку забирает AddFoodPanel (монтаж «Добавить» или уже открытый экран).
          if (target === 'nutrition_card_import') window.dispatchEvent(new Event('he-food-card-share'));
        }, 400);
        return;
      }
      if (
        target === 'training' ||
        target === 'nutrition' ||
        target === 'support' ||
        target === 'calendar' ||
        target === 'notes'
      ) {
        launchNavigateRef.current(target);
      }
    } catch {
      /* deep-link — необязательный слой */
    }
  }, []);

  // APK: one-shot deep-link из виджета обрабатываем на уровне App, а не только
  // на Главной. Приложение может восстановиться на последней вкладке — тогда
  // DashboardNative не смонтирован и target раньше «залипал» до возврата на
  // Главную (тап по виджету выглядел как обычный запуск приложения).
  useEffect(() => {
    if (!isNativeApp() || !initialized) return;
    let alive = true;
    const isAlive = () => alive;
    const applyTarget = async () => {
      try {
        const { consumeWidgetLaunch } = await import('./core/widget-bridge');
        const launch = await consumeWidgetLaunch();
        if (!alive || !launch || launch.target === 'home') return;
        await applyWidgetLaunch(launch, isAlive);
      } catch {
        /* deep-link — необязательный слой */
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') void applyTarget();
    };
    void applyTarget();
    // `onNewIntent` (день ▾/строка виджета при уже открытом приложении) не меняет
    // видимость WebView, поэтому ловим one-shot target коротким опросом.
    const poll = window.setInterval(() => {
      if (document.visibilityState === 'visible') void applyTarget();
    }, 3000);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      alive = false;
      window.clearInterval(poll);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [initialized, applyWidgetLaunch]);

  // Windows desktop: deep-link `healthengine://` открывает те же экраны, что и
  // тап по виджету Android. Cold start/второй экземпляр main отдаёт one-shot
  // через consumeDeepLink (очищает pending), live-ссылки при открытом окне
  // приходят событием onDeepLink. Один и тот же запуск на холодном старте
  // может прийти обоими путями — одинаковый ключ в пределах 1.5 с гасим.
  const applyWidgetLaunchRef = useRef(applyWidgetLaunch);
  applyWidgetLaunchRef.current = applyWidgetLaunch;
  useEffect(() => {
    if (!isDesktopApp() || !initialized) return;
    let alive = true;
    const isAlive = () => alive;
    const dedupe = createDesktopDeepLinkDeduper();
    const applyDesktopLaunch = (raw: unknown) => {
      if (!alive) return;
      try {
        const launch = normalizeDesktopDeepLink(raw);
        if (!launch || !dedupe(launch)) return;
        // Desktop-цели: `settings` открывает «Профиль → Настройки» (тот же
        // NAV_TARGETS, что у кнопок профиля), `reminder` — псевдоним «Заметок»
        // (id напоминания кладём в sessionStorage he:reminder-focus и он же
        // участвует в ключе дедупа).
        if (launch.target === 'settings') {
          openSectionRef.current('profile', 'settings');
          return;
        }
        if (launch.target === 'labs') {
          openSectionRef.current('labs');
          return;
        }
        // Deep links 3.0 (W5-27): цели всех хабов/экранов открывают/фокусируют
        // их вкладку рабочего пространства (openSection).
        if (
          launch.target === 'risks' ||
          launch.target === 'pharma' ||
          launch.target === 'profile' ||
          launch.target === 'journal' ||
          launch.target === 'coach' ||
          launch.target === 'articles' ||
          launch.target === 'marketplace' ||
          launch.target === 'health'
        ) {
          openSectionRef.current(launch.target);
          return;
        }
        if (launch.target === 'start') {
          // «Старт» открывается новой вкладкой рабочего пространства (как Ctrl+T).
          workspaceActions.newStartTab(getWorkspaceState().activePane, getLocale() === 'en' ? 'en' : 'ru');
          return;
        }
        if (launch.target === 'workspace') {
          const workspaceId = launch.workspaceId;
          if (!workspaceId) return;
          // Пресет рабочего пространства открывает оболочка (DesktopChrome) по
          // событию; id дублируем в window на случай холодного старта, когда
          // Chrome ещё не смонтирован и событие может не иметь слушателя.
          (window as unknown as { __hePendingWorkspaceId?: string }).__hePendingWorkspaceId = workspaceId;
          window.dispatchEvent(new CustomEvent('he:desktop-open-workspace', { detail: { id: workspaceId } }));
          return;
        }
        if (launch.target === 'note') {
          // Фокус заметки: NotesScreen разбирает `note:<encodeURIComponent(id)>`.
          const noteId = launch.noteId;
          const sub = noteId === null || noteId === undefined ? null : `note:${encodeURIComponent(String(noteId))}`;
          openSectionRef.current('notes', sub);
          return;
        }
        if (launch.target === 'quick') {
          // Quick Capture: оверлей слушает событие (DesktopChrome), навигации нет.
          window.dispatchEvent(
            new CustomEvent('he:desktop-quick-capture', { detail: { text: launch.quickText || '' } }),
          );
          return;
        }
        if (launch.target === 'reminder' && typeof launch.reminderId === 'number') {
          try {
            sessionStorage.setItem('he:reminder-focus', String(launch.reminderId));
          } catch {
            /* приватный режим/без storage — фокус напоминания необязателен */
          }
        }
        const mapped: WidgetLaunchInput = launch.target === 'reminder' ? { ...launch, target: 'notes' } : launch;
        void applyWidgetLaunchRef.current(mapped, isAlive);
      } catch {
        /* deep-link — необязательный слой */
      }
    };
    let off: (() => void) | undefined;
    try {
      off = desktopOnDeepLink((launch) => applyDesktopLaunch(launch));
      void desktopConsumeDeepLink()
        .then((launch) => {
          if (alive && launch) applyDesktopLaunch(launch);
        })
        .catch(() => {
          /* deep-link — необязательный слой */
        });
    } catch {
      /* deep-link — необязательный слой */
    }
    return () => {
      alive = false;
      try {
        off?.();
      } catch {
        /* ignore */
      }
    };
  }, [initialized]);

  // Мультиокно Windows (W5-52): вторичное окно получает маршрут вкладки от
  // main (`he:window-route`) и открывает его в активной вкладке.
  useEffect(() => {
    if (!isDesktopApp() || !initialized) return;
    let off: (() => void) | undefined;
    try {
      const subscribe = desktopOnWindowRoute;
      if (typeof subscribe === 'function') {
        off = subscribe((route) => {
          if (!route || typeof route.tab !== 'string') return;
          if (!isWorkspaceSection(route.tab)) return;
          workspaceActions.navigateActive(
            { tab: route.tab, subTab: typeof route.subTab === 'string' ? route.subTab : null },
            { title: typeof route.title === 'string' && route.title ? route.title : undefined },
          );
        });
      }
    } catch {
      /* маршрут окна — необязательный слой (частичный мост/старый preload) */
    }
    return () => {
      try {
        off?.();
      } catch {
        /* ignore */
      }
    };
  }, [initialized]);

  // Виджет не может показать свой Toast (broadcast/JS-слой) — принимаем notice
  // и показываем обычный toast приложения (например, «идёт тренировка другого дня»).
  useEffect(() => {
    const onNotice = (ev: Event) => {
      const text = String((ev as CustomEvent | undefined)?.detail?.text || '').trim();
      if (text) toastStore.warning(text);
    };
    window.addEventListener('he-widget-notice', onNotice);
    return () => window.removeEventListener('he-widget-notice', onNotice);
  }, []);

  // Deep-link: #pl-plan-<cycleId> или Telegram startapp=pl-plan-<cycleId>.
  // Маркер в sessionStorage читает SRCBBScreen и выбирает нужный цикл.
  useEffect(() => {
    const applyHash = () => {
      try {
        const hash = window.location.hash.match(/^#pl-plan-(.+)$/);
        const tgParam = (window as any).Telegram?.WebApp?.initDataUnsafe?.start_param;
        const param = typeof tgParam === 'string' && tgParam ? tgParam : hash?.[1];
        if (!param) return;
        const cycleId = decodeURIComponent(param.replace(/^pl-plan-/, ''));
        try {
          sessionStorage.setItem('he_pl_deeplink_cycle', cycleId);
        } catch {
          /* ignore */
        }
        go('training', `pl-plan:${cycleId}`);
      } catch (e) {
        console.warn('[App] deep-link failed:', e);
      }
    };
    applyHash();
    window.addEventListener('hashchange', applyHash);
    return () => window.removeEventListener('hashchange', applyHash);
  }, [go]);

  // Авто-скачивание на телефоне: страница открыта в браузере (не в WebView
  // Telegram) с хэшем #pl-download-<ext>-<base64> — скачиваем файл и чистим хэш.
  useEffect(() => {
    const applyDownload = () => {
      try {
        const m = window.location.hash.match(/^#pl-download-(xlsx|pdf|csv|json|txt)-([A-Za-z0-9+/=]+)$/);
        if (!m) return;
        const ext = m[1];
        const b64 = m[2];
        const mime: Record<string, string> = {
          xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          pdf: 'application/pdf',
          csv: 'text/csv',
          json: 'application/json',
          txt: 'text/plain',
        };
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const blob = new Blob([bytes], { type: mime[ext] || 'application/octet-stream' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        // Проход 172: имя скачанного файла — календарный день пользователя
        // (UTC-вырез местным утром давал вчерашнюю дату в имени плана).
        a.download = `pl-plan-${localIsoDate()}.${ext}`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => {
          try {
            URL.revokeObjectURL(url);
          } catch {
            /* ignore */
          }
        }, 500);
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      } catch (e) {
        console.warn('[App] auto-download failed:', e);
      }
    };
    applyDownload();
    window.addEventListener('hashchange', applyDownload);
    return () => window.removeEventListener('hashchange', applyDownload);
  }, []);

  // Свайпы между вкладками — хук useSwipeTabs выше (только APK).

  // Экраны рендерятся в переиспользуемую функцию: web/APK-ветка вызывает её
  // с глобальными tab/subTab/screenKey, desktop — из панелей рабочего
  // пространства со своим key/маршрутом (Precision Glass Workspace §11.4).
  const renderScreenFor = (
    screenTab: Tab,
    screenSub: string | null,
    key: string,
    desktopOpen?: (route: WorkspaceRoute, options?: { title?: string; newTab?: boolean }) => void,
  ) => {
    // Desktop-хабы (Тренинг/Питание/Анализы/Риски/Фарма/БАДы): на корне
    // раздела показываем Windows-лендинг вместо legacy-hero (только desktop).
    if (
      desktopOpen &&
      !screenSub &&
      (screenTab === 'training' ||
        screenTab === 'nutrition' ||
        screenTab === 'labs' ||
        screenTab === 'risks' ||
        screenTab === 'pharma' ||
        screenTab === 'support')
    ) {
      return (
        <Suspense fallback={<ScreenLoading />}>
          <DesktopHubLanding tab={screenTab} onOpen={desktopOpen} />
        </Suspense>
      );
    }
    const content = (() => {
      switch (screenTab) {
        case 'home':
          return <DashboardScreen key={key} onNavigate={handleNavigate} />;
        case 'pharma':
          return <PharmaScreen key={key} initialSubTab={screenSub || undefined} />;
        case 'support':
          return <SupportScreen key={key} onNavigate={handleNavigate} initialSubTab={screenSub || undefined} />;
        case 'training':
          return <TrainingScreen key={key} initialSubTab={screenSub || undefined} onNavigate={handleNavigate} />;
        case 'labs':
          return (
            <InfoErrorBoundary label="Лаборатория">
              <LabsScreen key={key} initialSubTab={screenSub || undefined} onNavigate={handleNavigate} />
            </InfoErrorBoundary>
          );
        case 'risks':
          return <RiskScreen key={key} onNavigate={handleNavigate} initialSubTab={screenSub || undefined} />;
        case 'nutrition':
          return <NutritionScreen key={key} initialSubTab={screenSub || undefined} />;
        case 'marketplace':
          return <MarketplaceScreen key={key} />;
        case 'profile':
          return (
            <InfoErrorBoundary label="Профиль" onRetry={() => window.location.reload()}>
              <ProfileScreen_v2 key={key} onNavigate={handleNavigate} initialSubTab={screenSub || undefined} />
            </InfoErrorBoundary>
          );
        case 'articles':
          return <ArticlesScreen key={key} />;
        case 'coach': {
          const goTool = (tool: 'log' | 'notes' | 'planner') => {
            if (tool === 'log') go('journal');
            else if (tool === 'notes') go('notes');
            else go('calendar');
          };
          return (
            <InfoErrorBoundary label="Режим тренера" onRetry={() => window.location.reload()}>
              <CoachScreen
                key={key}
                initialSubTab={screenSub || undefined}
                onBack={goBack}
                onNavigate={handleNavigate}
                onOpenAthleteSection={(athleteId: string, target: 'log' | 'notes' | 'planner') => {
                  const tool = target === 'log' ? 'journal' : target === 'notes' ? 'notes' : 'calendar';
                  go(tool, `athlete:${athleteId}`);
                }}
                onOpenTool={goTool}
              />
            </InfoErrorBoundary>
          );
        }
        case 'calendar':
          return (
            <InfoErrorBoundary label="Календарь" onRetry={() => window.location.reload()}>
              <CalendarScreen key={key} initialSubTab={screenSub || undefined} onBack={goBack} />
            </InfoErrorBoundary>
          );
        case 'notes':
          return (
            <InfoErrorBoundary label="Заметки" onRetry={() => window.location.reload()}>
              <NotesScreen key={key} initialSubTab={screenSub || undefined} onBack={goBack} />
            </InfoErrorBoundary>
          );
        case 'journal':
          return (
            <InfoErrorBoundary label="Журнал" onRetry={() => window.location.reload()}>
              <JournalScreen
                key={key}
                initialSubTab={screenSub || undefined}
                onBack={goBack}
                onOpenCoach={() => go('coach')}
              />
            </InfoErrorBoundary>
          );
        case 'health':
          // Хаб «Здоровье» (волна 17): 4 карточки-сегмента → легаси-экраны
          // labs/risks/pharma/support остаются валидными deep-link-вкладками.
          return <HealthHub key={key} onOpen={(target) => go(target)} />;
        default:
          return <DashboardScreen key={key} onNavigate={handleNavigate} />;
      }
    })();
    // Ленивый экран может отдать чанк не сразу — показываем тот же скелет,
    // что и на старте, а не пустоту.
    const legacyScreen = <Suspense fallback={<ScreenLoading />}>{content}</Suspense>;
    const Shell = desktopOpen ? DESKTOP_SCREEN_SHELLS[screenTab] : undefined;
    if (!Shell || !desktopOpen) return legacyScreen;
    // Оболочка добавляет desktop-хром (панель «К обзору» + название) поверх
    // легаси-экрана; к хабу возвращаем только у разделов с лендингом.
    const openDesktop = desktopOpen;
    const onBackHub = DESKTOP_HUB_SECTIONS.has(screenTab)
      ? () => openDesktop({ tab: screenTab as WorkspaceRoute['tab'], subTab: null })
      : undefined;
    return (
      <Suspense fallback={<ScreenLoading />}>
        <Shell onBackHub={onBackHub} subTab={screenSub ?? undefined} onOpenRoute={(route) => openDesktop(route)}>
          {legacyScreen}
        </Shell>
      </Suspense>
    );
  };

  const renderContent = () => {
    if (!initialized) return <ScreenLoading />;
    if (isDesktopApp()) {
      return (
        <Suspense fallback={<ScreenLoading />}>
          <DesktopWorkspaceRoot
            renderScreen={(route, key, ctx) => renderScreenFor(route.tab as Tab, route.subTab, key, ctx.open)}
          />
        </Suspense>
      );
    }
    const key = `screen-${tab}-${subTab || 'main'}-${screenKey}`;
    return renderScreenFor(tab, subTab, key);
  };

  return (
    <div className="app">
      {isDesktopApp() && initialized && !appLocked && (
        // Skip-link — самый первый фокусируемый элемент в DOM (оболочка
        // DesktopChrome рендерится после <main>, поэтому ссылка живёт здесь,
        // а не в title bar: иначе Tab начинал обход с контента).
        <DesktopSkipLink />
      )}
      <DarkBg />
      <main
        ref={mainRef}
        data-desktop-tab={isDesktopApp() ? tab : undefined}
        style={{
          position: 'relative',
          // Без z-index: main не должен создавать stacking context, иначе
          // position:fixed модалки/оверлеи внутри main оказываются НИЖЕ
          // фиксированного дока .tabs (z-index:100), несмотря на свои z-index.
          flex: 1,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          minHeight: 0,
        }}
      >
        <HeroImg
          webp="/bg-profile.webp"
          src="/bg-profile.png"
          alt=""
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'fill',
            zIndex: 0,
            pointerEvents: 'none',
            opacity: 0.3,
          }}
        />
        {/* ContextBar оболочки (web/TG/APK): крошки/заголовок · поиск (⌘K) ·
            синк · язык · аватар→Профиль. На Windows-десктопе его роль играет
            DesktopChrome, поэтому там бар не монтируется. */}
        {!isDesktopApp() && (
          <AppContextBar
            tab={tab}
            navBadges={navBadges}
            onBack={shellBack}
            onOpenPalette={openPalette}
            onAvatar={() => go('profile')}
            actions={
              <span className="lx-bar__pills">
                <KvSyncButton />
                <LocaleToggle />
              </span>
            }
          />
        )}
        <div
          // Windows-десктоп живёт на DesktopChrome: отступы мобильной оболочки
          // (bar/rail) ему не нужны — класс lx-shell-content только вне desktop.
          className={(isDesktopApp() ? '' : 'lx-shell-content') + (slideDir ? ` tab-slide-${slideDir}` : '')}
          style={{
            position: 'relative',
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          {/* Пока открыто пространство атлета — полоса предупреждения сверху. */}
          <DataSpaceBanner />
          <KvErrorBanner />
          {renderContent()}
        </div>
      </main>
      <ToastContainer />
      <KvUpdateBanner />
      {appLocked && !isDesktopApp() && <NativeAppLock onUnlocked={() => setAppLocked(false)} />}
      {appLocked && isDesktopApp() && (
        <Suspense
          fallback={
            <div
              data-desktop="lock-fallback"
              aria-hidden="true"
              style={{
                position: 'fixed',
                inset: 0,
                zIndex: 2147483000,
                background: '#050b16',
              }}
            />
          }
        >
          <DesktopAppLock onUnlocked={() => setAppLocked(false)} />
        </Suspense>
      )}
      {/* Оболочка UI-W1: Command Palette (⌘K/Ctrl+K/«/») и Quick Sheet «＋»
          (быстрые действия + вторичные экраны). Заменяет глобальный FAB. */}
      {!isDesktopApp() && (
        <AppOverlays
          paletteOpen={paletteOpen}
          onClosePalette={() => setPaletteOpen(false)}
          quickOpen={quickOpen}
          onCloseQuick={() => setQuickOpen(false)}
          onPaletteAction={runPaletteAction}
          onQuickAction={runQuickAction}
          onSecondaryTab={(t) => go(t as Tab)}
        />
      )}
      {/* Офлайн-пилюля — ТОЛЬКО APK (в TG/web ветка не монтируется). */}
      {isNativeApp() && !appLocked && initialized && <NativeOfflinePill />}
      {/* Web/PWA офлайн-пилюля: только не-APK, честно сообщает о локальном сохранении. */}
      {!isNativeApp() && !appLocked && initialized && <WebOfflinePill />}
      {/* Режим тренера: угловая кнопка «в свой профиль» — пока режим включён.
          На самом экране тренера (и на hero профиля) она не нужна. */}
      {!appLocked && initialized && !isDesktopApp() && (
        <CoachCornerButton hidden={tab === 'coach' || tab === 'profile'} onOpenCoach={() => go('coach')} />
      )}
      {isDesktopApp() ? (
        initialized && !appLocked ? (
          <Suspense fallback={null}>
            <DesktopChrome
              activeTab={tab}
              navBadges={navBadges}
              onNavigate={handleNavigate}
              rightSlot={
                <>
                  <KvSyncButton />
                  <LocaleToggle />
                </>
              }
            />
          </Suspense>
        ) : null
      ) : (
        <>
          {/* Нижний док 5 слотов (mobile/APK/web < 1180) и левый Rail
              (desktop-web ≥ 1180): CSS переключает их по платформе и ширине. */}
          <AppDock
            tab={tab}
            navBadges={navBadges}
            quickOpen={quickOpen}
            onNavigate={(t) => go(t as Tab)}
            onOpenQuick={openQuick}
            onPrefetch={prefetchScreen}
          />
          <AppSideRail tab={tab} navBadges={navBadges} onNavigate={(t) => go(t as Tab)} onPrefetch={prefetchScreen} />
        </>
      )}
    </div>
  );
}
