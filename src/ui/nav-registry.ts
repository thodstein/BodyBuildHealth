/**
 * nav-registry.ts — единый реестр навигации Lumen Ledger (волна 17 / UI-W1).
 *
 * Источник правды для оболочки: 5 слотов дока (Сегодня · Тренировка · ＋ · Здоровье ·
 * Питание), хаб «Здоровье» (4 сегмента на легаси-вкладках labs/risks/pharma/support),
 * вторичные экраны (Профиль/Календарь/Заметки/Журнал/Тренер/Статьи/Магазин), Quick Sheet
 * и палитра команд. App.tsx рендерит док/рейл/палитру из этого реестра; старые `Tab`-id
 * и алиасы остаются валидными (`NAV_TARGETS`/`resolveNavTarget` не меняются).
 *
 * Решение UI-W1 (зафиксировано): 5 слотов — `home` · `training` · `＋` · `health` ·
 * `nutrition`; Профиль — аватар в ContextBar и Quick Sheet.
 */
import type { IconName } from './kit/Icon';
import type { Locale } from '../data/interactions-labels';

export interface LocalizedLabel {
  ru: string;
  en: string;
}

/** Все легаси-вкладки (валидные значения `Tab` до UI-W1). */
export const LEGACY_TAB_IDS = [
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
] as const;

export type LegacyTabId = (typeof LEGACY_TAB_IDS)[number];

/** Слоты нижнего дока: 4 пункта + центральная «＋». */
export const DOCK_SLOTS = ['home', 'training', 'plus', 'health', 'nutrition'] as const;
export type DockSlot = (typeof DOCK_SLOTS)[number];

export type PrimaryDestinationId = 'home' | 'training' | 'health' | 'nutrition';

/** Полный набор значений `Tab` в App: легаси-вкладки + новый хаб `health`. */
export type RegistryTabId = LegacyTabId | 'health';

export const KNOWN_REGISTRY_TABS: readonly RegistryTabId[] = [...LEGACY_TAB_IDS, 'health'];

/** Порядок свайпов (APK) по primary-направлениям. */
export const SWIPE_ORDER: readonly PrimaryDestinationId[] = ['home', 'training', 'health', 'nutrition'];

/** Сегменты хаба «Здоровье» — переходные легаси-экраны (UI-W5 перерисует их внутри хаба). */
export type HealthSegmentId = 'labs' | 'risks' | 'pharma' | 'support';

export interface HubSegmentDef {
  id: HealthSegmentId;
  tab: LegacyTabId;
  icon: IconName;
  label: LocalizedLabel;
  desc: LocalizedLabel;
}

export const HEALTH_SEGMENTS: readonly HubSegmentDef[] = [
  {
    id: 'labs',
    tab: 'labs',
    icon: 'flask',
    label: { ru: 'Анализы', en: 'Labs' },
    desc: { ru: 'Панели, тренды, скоры', en: 'Panels, trends, scores' },
  },
  {
    id: 'risks',
    tab: 'risks',
    icon: 'shield',
    label: { ru: 'Риски', en: 'Risks' },
    desc: { ru: 'PREVENT, SCORE2, FIB-4', en: 'PREVENT, SCORE2, FIB-4' },
  },
  {
    id: 'pharma',
    tab: 'pharma',
    icon: 'pill',
    label: { ru: 'Фарма', en: 'Pharma' },
    desc: { ru: 'Курс, PK/PD, каталог', en: 'Course, PK/PD, catalog' },
  },
  {
    id: 'support',
    tab: 'support',
    icon: 'leaf',
    label: { ru: 'БАДы', en: 'Supplements' },
    desc: { ru: 'Стек, синергии, расчёты', en: 'Stack, synergy, tools' },
  },
];

export interface NavDestinationDef {
  id: PrimaryDestinationId;
  /** Значение `Tab`, в которое ведёт пункт дока. */
  tab: RegistryTabId;
  icon: IconName;
  label: LocalizedLabel;
  title: LocalizedLabel;
  overline?: LocalizedLabel;
  /** Вкладки (включая сегменты хаба), при которых пункт дока считается активным. */
  matches: readonly RegistryTabId[];
  /** Ключи `getNavBadges()`, агрегируемые в бейдж пункта. */
  badgeKeys?: readonly string[];
}

export const PRIMARY_DESTINATIONS: readonly NavDestinationDef[] = [
  {
    id: 'home',
    tab: 'home',
    icon: 'home',
    label: { ru: 'Сегодня', en: 'Today' },
    title: { ru: 'Сегодня', en: 'Today' },
    overline: { ru: 'BodyBuildHealth', en: 'BodyBuildHealth' },
    matches: ['home'],
  },
  {
    id: 'training',
    tab: 'training',
    icon: 'dumbbell',
    label: { ru: 'Тренировка', en: 'Training' },
    title: { ru: 'Тренировка', en: 'Training' },
    overline: { ru: 'Журнал мастера', en: 'Master ledger' },
    matches: ['training'],
  },
  {
    id: 'health',
    tab: 'health',
    icon: 'heart',
    label: { ru: 'Здоровье', en: 'Health' },
    title: { ru: 'Здоровье', en: 'Health' },
    overline: { ru: 'Хаб здоровья', en: 'Health hub' },
    matches: ['health', 'labs', 'risks', 'pharma', 'support'],
    badgeKeys: ['labs', 'risks', 'pharma', 'support'],
  },
  {
    id: 'nutrition',
    tab: 'nutrition',
    icon: 'utensils',
    label: { ru: 'Питание', en: 'Nutrition' },
    title: { ru: 'Питание', en: 'Nutrition' },
    overline: { ru: 'Дневник и план', en: 'Diary & plan' },
    matches: ['nutrition'],
  },
];

export interface SecondaryDestinationDef {
  id: LegacyTabId;
  tab: LegacyTabId;
  icon: IconName;
  label: LocalizedLabel;
  title: LocalizedLabel;
  group: 'personal' | 'content';
}

export const SECONDARY_DESTINATIONS: readonly SecondaryDestinationDef[] = [
  {
    id: 'profile',
    tab: 'profile',
    icon: 'user',
    label: { ru: 'Профиль', en: 'Profile' },
    title: { ru: 'Профиль', en: 'Profile' },
    group: 'personal',
  },
  {
    id: 'calendar',
    tab: 'calendar',
    icon: 'calendar',
    label: { ru: 'Календарь', en: 'Calendar' },
    title: { ru: 'Календарь', en: 'Calendar' },
    group: 'personal',
  },
  {
    id: 'notes',
    tab: 'notes',
    icon: 'notebook',
    label: { ru: 'Заметки', en: 'Notes' },
    title: { ru: 'Заметки', en: 'Notes' },
    group: 'personal',
  },
  {
    id: 'journal',
    tab: 'journal',
    icon: 'activity',
    label: { ru: 'Журнал', en: 'Journal' },
    title: { ru: 'Журнал', en: 'Journal' },
    group: 'personal',
  },
  {
    id: 'coach',
    tab: 'coach',
    icon: 'target',
    label: { ru: 'Тренер', en: 'Coach' },
    title: { ru: 'Режим тренера', en: 'Coach mode' },
    group: 'personal',
  },
  {
    id: 'articles',
    tab: 'articles',
    icon: 'bookOpen',
    label: { ru: 'Статьи', en: 'Articles' },
    title: { ru: 'Статьи', en: 'Articles' },
    group: 'content',
  },
  {
    id: 'marketplace',
    tab: 'marketplace',
    icon: 'bag',
    label: { ru: 'Магазин', en: 'Store' },
    title: { ru: 'Магазин', en: 'Store' },
    group: 'content',
  },
];

/** Быстрые действия Quick Sheet («＋»). */
export type QuickActionId = 'meal' | 'water' | 'workout' | 'measure' | 'note' | 'event';

export interface QuickActionDef {
  id: QuickActionId;
  icon: IconName;
  label: LocalizedLabel;
  hint: LocalizedLabel;
}

export const QUICK_ACTIONS: readonly QuickActionDef[] = [
  {
    id: 'meal',
    icon: 'bowl',
    label: { ru: 'Приём пищи', en: 'Log a meal' },
    hint: { ru: 'Дневник → добавить еду', en: 'Diary → add food' },
  },
  {
    id: 'water',
    icon: 'droplet',
    label: { ru: 'Вода +250 мл', en: 'Water +250 ml' },
    hint: { ru: 'Сразу в дневник воды', en: 'Straight to the water log' },
  },
  {
    id: 'workout',
    icon: 'dumbbell',
    label: { ru: 'Тренировка', en: 'Workout' },
    hint: { ru: 'Запись в дневник', en: 'Log in the diary' },
  },
  {
    id: 'measure',
    icon: 'scale',
    label: { ru: 'Замеры тела', en: 'Measurements' },
    hint: { ru: 'Обхваты и вес', en: 'Girths and weight' },
  },
  {
    id: 'note',
    icon: 'edit',
    label: { ru: 'Заметка', en: 'Note' },
    hint: { ru: 'Быстрая запись', en: 'Quick capture' },
  },
  {
    id: 'event',
    icon: 'calendar',
    label: { ru: 'Событие', en: 'Event' },
    hint: { ru: 'Календарь и план', en: 'Calendar and plan' },
  },
];

/** Переходы в Quick Sheet: вторичные экраны + Профиль. */
export const QUICK_SHEET_LINKS: readonly LegacyTabId[] = [
  'calendar',
  'notes',
  'journal',
  'coach',
  'articles',
  'marketplace',
  'profile',
];

export function pickLabel(label: LocalizedLabel, locale: Locale): string {
  return locale === 'en' ? label.en : label.ru;
}

export function isValidRegistryTab(value: unknown): value is RegistryTabId {
  return typeof value === 'string' && (KNOWN_REGISTRY_TABS as readonly string[]).includes(value);
}

/** Primary-направление, к которому относится вкладка (для подсветки дока и свайпов). */
export function destinationForTab(tab: RegistryTabId): NavDestinationDef | null {
  for (const dest of PRIMARY_DESTINATIONS) {
    if (dest.tab === tab || (dest.matches as readonly string[]).includes(tab)) return dest;
  }
  return null;
}

export function isPrimaryTab(tab: RegistryTabId): boolean {
  return destinationForTab(tab) !== null;
}

export function findDestination(id: PrimaryDestinationId): NavDestinationDef | null {
  return PRIMARY_DESTINATIONS.find((d) => d.id === id) ?? null;
}

export function secondaryForTab(tab: LegacyTabId): SecondaryDestinationDef | null {
  return SECONDARY_DESTINATIONS.find((d) => d.tab === tab) ?? null;
}

/** Сегмент хаба «Здоровье» для легаси-вкладки (labs/risks/pharma/support). */
export function healthSegmentForTab(tab: RegistryTabId): HubSegmentDef | null {
  return HEALTH_SEGMENTS.find((s) => s.tab === tab) ?? null;
}

export function isHealthTab(tab: RegistryTabId): boolean {
  return tab === 'health' || healthSegmentForTab(tab) !== null;
}

/** Вкладки-инструменты (не в доке; на них есть своя кнопка «назад»). */
export function isToolTab(tab: RegistryTabId): boolean {
  return tab === 'coach' || tab === 'calendar' || tab === 'notes' || tab === 'journal';
}

/** Заголовок экрана для ContextBar. */
export function tabTitle(tab: RegistryTabId, locale: Locale): string {
  const seg = healthSegmentForTab(tab);
  if (seg) return pickLabel(seg.label, locale);
  const dest = PRIMARY_DESTINATIONS.find((d) => d.tab === tab);
  if (dest) return pickLabel(dest.title, locale);
  const sec = tab !== 'health' ? secondaryForTab(tab as LegacyTabId) : null;
  if (sec) return pickLabel(sec.title, locale);
  return locale === 'en' ? 'Health Engine' : 'Health Engine';
}

/** Надзаголовок экрана (если есть у primary-направления). */
export function tabOverline(tab: RegistryTabId, locale: Locale): string | undefined {
  const dest = PRIMARY_DESTINATIONS.find((d) => d.tab === tab);
  return dest?.overline ? pickLabel(dest.overline, locale) : undefined;
}

export function tabIcon(tab: RegistryTabId): IconName {
  const seg = healthSegmentForTab(tab);
  if (seg) return seg.icon;
  const dest = PRIMARY_DESTINATIONS.find((d) => d.tab === tab);
  if (dest) return dest.icon;
  const sec = tab !== 'health' ? secondaryForTab(tab as LegacyTabId) : null;
  return sec ? sec.icon : 'grid';
}

/** Крошки ContextBar: «Здоровье / Анализы» для сегментов хаба; для primary — пусто. */
export function tabCrumbs(tab: RegistryTabId, locale: Locale): string[] {
  const seg = healthSegmentForTab(tab);
  if (seg) {
    const health = findDestination('health');
    return [health ? pickLabel(health.title, locale) : 'Здоровье', pickLabel(seg.label, locale)];
  }
  return [];
}

/**
 * Бейдж пункта дока: для направлений с `badgeKeys` агрегирует сигналы
 * (сумма чисел; маркер `!` если есть нечисловой сигнал); иначе — бейдж вкладки.
 */
export function dockBadge(
  navBadges: Record<string, string> | null | undefined,
  destination: NavDestinationDef,
): string {
  const map = navBadges || {};
  if (!destination.badgeKeys || destination.badgeKeys.length === 0) {
    return map[destination.tab as string] ?? '';
  }
  let sum = 0;
  let marker = '';
  for (const key of destination.badgeKeys) {
    const raw = String(map[key] ?? '').trim();
    if (!raw) continue;
    const n = Number(raw);
    if (Number.isFinite(n) && raw !== '!') sum += Math.max(0, Math.floor(n));
    else if (!marker) marker = raw === '99+' ? '99+' : raw;
  }
  if (marker) return marker;
  if (sum <= 0) return '';
  return sum > 99 ? '99+' : String(sum);
}

/** Следующая вкладка свайпа (по кругу) или null, если свайп не применяется. */
export function nextSwipeTab(currentTab: RegistryTabId, dir: 'left' | 'right'): RegistryTabId | null {
  const dest = destinationForTab(currentTab);
  if (!dest) return null;
  const idx = SWIPE_ORDER.indexOf(dest.id);
  if (idx < 0) return null;
  const nextId =
    dir === 'left'
      ? SWIPE_ORDER[(idx + 1) % SWIPE_ORDER.length]
      : SWIPE_ORDER[(idx - 1 + SWIPE_ORDER.length) % SWIPE_ORDER.length];
  const nextDest = findDestination(nextId);
  if (!nextDest || nextDest.tab === currentTab) return null;
  return nextDest.tab;
}

/** Человекочитаемая подпись вторичного экрана (по вкладке). */
export function secondaryTitle(tab: LegacyTabId, locale: Locale): string {
  const sec = secondaryForTab(tab);
  return sec ? pickLabel(sec.title, locale) : tab;
}

/* ── Недавние переходы для палитры команд ─────────────────────────────────── */

export const NAV_RECENT_KEY = 'he_nav_recent_v1';
export const NAV_RECENT_MAX = 8;

export function loadRecentNav(): RegistryTabId[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(NAV_RECENT_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: RegistryTabId[] = [];
    for (const value of parsed) {
      if (!isValidRegistryTab(value) || out.includes(value)) continue;
      out.push(value);
      if (out.length >= NAV_RECENT_MAX) break;
    }
    return out;
  } catch {
    return [];
  }
}

export function rememberNav(tab: RegistryTabId): void {
  try {
    if (typeof localStorage === 'undefined' || !isValidRegistryTab(tab)) return;
    const prev = loadRecentNav().filter((t) => t !== tab);
    const next = [tab, ...prev].slice(0, NAV_RECENT_MAX);
    localStorage.setItem(NAV_RECENT_KEY, JSON.stringify(next));
  } catch {
    /* приватный режим / квота — необязательная память палитры */
  }
}

export function clearRecentNav(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(NAV_RECENT_KEY);
  } catch {
    /* ignore */
  }
}
