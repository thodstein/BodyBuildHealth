/**
 * nav-registry.test.ts — контракт единого реестра навигации (волна 17 / UI-W1).
 *
 * Проверяет: 5 слотов дока, покрытие всех легаси-вкладок `Tab`, сегменты хаба
 * «Здоровье», вторичные экраны, быстрые действия, свайп-порядок, агрегацию
 * бейджей, заголовки/крошки RU/EN и память недавних переходов палитры.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DOCK_SLOTS,
  HEALTH_SEGMENTS,
  KNOWN_REGISTRY_TABS,
  LEGACY_TAB_IDS,
  NAV_RECENT_KEY,
  NAV_RECENT_MAX,
  PRIMARY_DESTINATIONS,
  QUICK_ACTIONS,
  QUICK_SHEET_LINKS,
  SECONDARY_DESTINATIONS,
  SWIPE_ORDER,
  clearRecentNav,
  destinationForTab,
  dockBadge,
  findDestination,
  healthSegmentForTab,
  isHealthTab,
  isPrimaryTab,
  isValidRegistryTab,
  isToolTab,
  loadRecentNav,
  nextSwipeTab,
  pickLabel,
  rememberNav,
  secondaryForTab,
  secondaryTitle,
  tabCrumbs,
  tabIcon,
  tabOverline,
  tabTitle,
} from '../nav-registry';

describe('nav-registry — 5 слотов дока и покрытие вкладок', () => {
  it('док = Сегодня · Тренировка · ＋ · Здоровье · Питание', () => {
    expect(DOCK_SLOTS).toEqual(['home', 'training', 'plus', 'health', 'nutrition']);
    expect(PRIMARY_DESTINATIONS.map((d) => d.id)).toEqual(['home', 'training', 'health', 'nutrition']);
    expect(PRIMARY_DESTINATIONS.map((d) => d.tab)).toEqual(['home', 'training', 'health', 'nutrition']);
    expect(SWIPE_ORDER).toEqual(['home', 'training', 'health', 'nutrition']);
  });

  it('у направлений и вторичных непустые RU/EN подписи и существующие иконки', () => {
    for (const d of [...PRIMARY_DESTINATIONS, ...SECONDARY_DESTINATIONS]) {
      expect(d.label.ru.trim().length, d.id).toBeGreaterThan(0);
      expect(d.label.en.trim().length, d.id).toBeGreaterThan(0);
      expect(d.icon.trim().length, d.id).toBeGreaterThan(0);
    }
    for (const seg of HEALTH_SEGMENTS) {
      expect(seg.label.ru.trim().length, seg.id).toBeGreaterThan(0);
      expect(seg.label.en.trim().length, seg.id).toBeGreaterThan(0);
      expect(seg.desc.ru.trim().length, seg.id).toBeGreaterThan(0);
      expect(seg.icon.trim().length, seg.id).toBeGreaterThan(0);
    }
  });

  it('все легаси-вкладки покрыты: primary, сегменты хаба или вторичные', () => {
    const covered = new Set<string>();
    for (const d of PRIMARY_DESTINATIONS) {
      covered.add(d.tab);
      for (const m of d.matches) covered.add(m);
    }
    for (const s of SECONDARY_DESTINATIONS) covered.add(s.tab);
    for (const tab of LEGACY_TAB_IDS) {
      expect(covered.has(tab), `вкладка ${tab} не покрыта реестром`).toBe(true);
    }
    expect(HEALTH_SEGMENTS.map((s) => s.tab)).toEqual(['labs', 'risks', 'pharma', 'support']);
    expect(new Set(KNOWN_REGISTRY_TABS).size).toBe(KNOWN_REGISTRY_TABS.length);
    expect(KNOWN_REGISTRY_TABS).toContain('health');
    for (const tab of LEGACY_TAB_IDS) expect(KNOWN_REGISTRY_TABS).toContain(tab);
  });

  it('вторичные не пересекаются с primary и покрывают 7 экранов', () => {
    const primary = new Set<string>(PRIMARY_DESTINATIONS.flatMap((d) => [d.tab, ...d.matches]));
    for (const s of SECONDARY_DESTINATIONS) {
      expect(primary.has(s.tab), `${s.tab} не должен быть primary`).toBe(false);
    }
    expect(SECONDARY_DESTINATIONS.map((s) => s.tab)).toEqual([
      'profile',
      'calendar',
      'notes',
      'journal',
      'coach',
      'articles',
      'marketplace',
    ]);
    expect([...QUICK_SHEET_LINKS].sort()).toEqual(SECONDARY_DESTINATIONS.map((s) => s.tab).sort());
  });
});

describe('nav-registry — резолв и свайп', () => {
  it('destinationForTab: легаси-вкладки здоровья подсвечивают слот «Здоровье»', () => {
    expect(destinationForTab('home')?.id).toBe('home');
    expect(destinationForTab('training')?.id).toBe('training');
    expect(destinationForTab('health')?.id).toBe('health');
    expect(destinationForTab('labs')?.id).toBe('health');
    expect(destinationForTab('risks')?.id).toBe('health');
    expect(destinationForTab('pharma')?.id).toBe('health');
    expect(destinationForTab('support')?.id).toBe('health');
    expect(destinationForTab('nutrition')?.id).toBe('nutrition');
    for (const s of SECONDARY_DESTINATIONS) expect(destinationForTab(s.tab)).toBeNull();
    expect(isPrimaryTab('labs')).toBe(true);
    expect(isPrimaryTab('profile')).toBe(false);
  });

  it('nextSwipeTab идёт по кругу 4 направлений; с вторичных — null', () => {
    expect(nextSwipeTab('home', 'left')).toBe('training');
    expect(nextSwipeTab('training', 'left')).toBe('health');
    expect(nextSwipeTab('health', 'left')).toBe('nutrition');
    expect(nextSwipeTab('nutrition', 'left')).toBe('home');
    expect(nextSwipeTab('home', 'right')).toBe('nutrition');
    expect(nextSwipeTab('nutrition', 'right')).toBe('health');
    // На легаси-вкладке сегмента свайп ведёт к соседнему направлению.
    expect(nextSwipeTab('labs', 'left')).toBe('nutrition');
    expect(nextSwipeTab('labs', 'right')).toBe('training');
    expect(nextSwipeTab('profile', 'left')).toBeNull();
    expect(nextSwipeTab('notes', 'right')).toBeNull();
  });

  it('isValidRegistryTab принимает health и все легаси-id, отвергает мусор', () => {
    for (const t of KNOWN_REGISTRY_TABS) expect(isValidRegistryTab(t)).toBe(true);
    expect(isValidRegistryTab('health')).toBe(true);
    expect(isValidRegistryTab('unknown')).toBe(false);
    expect(isValidRegistryTab(null)).toBe(false);
    expect(isValidRegistryTab(42)).toBe(false);
  });

  it('isToolTab — только coach/calendar/notes/journal', () => {
    expect(LEGACY_TAB_IDS.filter((t) => isToolTab(t))).toEqual(['coach', 'calendar', 'notes', 'journal']);
    expect(isToolTab('health')).toBe(false);
  });
});

describe('nav-registry — хаб «Здоровье»', () => {
  it('сегменты хаба: labs/risks/pharma/support с легаси-вкладками', () => {
    expect(HEALTH_SEGMENTS.map((s) => s.id)).toEqual(['labs', 'risks', 'pharma', 'support']);
    expect(healthSegmentForTab('labs')?.id).toBe('labs');
    expect(healthSegmentForTab('support')?.id).toBe('support');
    expect(healthSegmentForTab('health')).toBeNull();
    expect(healthSegmentForTab('nutrition')).toBeNull();
    expect(isHealthTab('health')).toBe(true);
    expect(isHealthTab('pharma')).toBe(true);
    expect(isHealthTab('nutrition')).toBe(false);
  });

  it('заголовок, крошки и иконка для хаба и сегментов (RU/EN)', () => {
    expect(tabTitle('health', 'ru')).toBe('Здоровье');
    expect(tabTitle('health', 'en')).toBe('Health');
    expect(tabTitle('labs', 'ru')).toBe('Анализы');
    expect(tabTitle('support', 'en')).toBe('Supplements');
    expect(tabCrumbs('labs', 'ru')).toEqual(['Здоровье', 'Анализы']);
    expect(tabCrumbs('pharma', 'en')).toEqual(['Health', 'Pharma']);
    expect(tabCrumbs('health', 'ru')).toEqual([]);
    expect(tabCrumbs('home', 'ru')).toEqual([]);
    expect(tabIcon('health')).toBe('heart');
    expect(tabIcon('risks')).toBe('shield');
    expect(tabIcon('profile')).toBe('user');
    expect(tabIcon('calendar')).toBe('calendar');
    expect(tabOverline('health', 'ru')).toBe('Хаб здоровья');
    expect(tabOverline('labs', 'ru')).toBeUndefined();
  });

  it('все легаси-вкладки имеют заголовок и иконку', () => {
    for (const tab of LEGACY_TAB_IDS) {
      expect(tabTitle(tab, 'ru').trim().length, tab).toBeGreaterThan(0);
      expect(tabTitle(tab, 'en').trim().length, tab).toBeGreaterThan(0);
      expect(tabIcon(tab).trim().length, tab).toBeGreaterThan(0);
    }
    expect(secondaryForTab('profile')?.group).toBe('personal');
    expect(secondaryForTab('articles')?.group).toBe('content');
    expect(secondaryForTab('home')).toBeNull();
    expect(secondaryTitle('marketplace', 'ru')).toBe('Магазин');
    expect(secondaryTitle('marketplace', 'en')).toBe('Store');
  });
});

describe('nav-registry — бейджи и быстрые действия', () => {
  const health = () => findDestination('health')!;

  it('бейдж «Здоровье» агрегирует support (число, 99+, маркер !) и другие ключи', () => {
    expect(dockBadge({ support: '' }, health())).toBe('');
    expect(dockBadge({ support: '3' }, health())).toBe('3');
    expect(dockBadge({ support: '99+' }, health())).toBe('99+');
    expect(dockBadge({ support: '60', labs: '50' }, health())).toBe('99+');
    expect(dockBadge({ support: '!', labs: '2' }, health())).toBe('!');
    expect(dockBadge({}, health())).toBe('');
    expect(dockBadge(null, health())).toBe('');
  });

  it('бейдж обычного слота — из своего ключа', () => {
    const home = findDestination('home')!;
    expect(dockBadge({ home: '5' }, home)).toBe('5');
    expect(dockBadge({ support: '5' }, home)).toBe('');
  });

  it('6 быстрых действий Quick Sheet', () => {
    expect(QUICK_ACTIONS.map((a) => a.id)).toEqual(['meal', 'water', 'workout', 'measure', 'note', 'event']);
    for (const a of QUICK_ACTIONS) {
      expect(a.label.ru.trim().length, a.id).toBeGreaterThan(0);
      expect(a.label.en.trim().length, a.id).toBeGreaterThan(0);
      expect(a.hint.ru.trim().length, a.id).toBeGreaterThan(0);
      expect(a.icon.trim().length, a.id).toBeGreaterThan(0);
    }
  });

  it('pickLabel выбирает язык', () => {
    expect(pickLabel({ ru: 'Анализы', en: 'Labs' }, 'ru')).toBe('Анализы');
    expect(pickLabel({ ru: 'Анализы', en: 'Labs' }, 'en')).toBe('Labs');
    expect(NAV_RECENT_KEY).toBe('he_nav_recent_v1');
  });
});

describe('nav-registry — недавние переходы палитры', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('rememberNav: дедупликация, свежие впереди, максимум 8, невалидные отбрасываются', () => {
    expect(loadRecentNav()).toEqual([]);
    rememberNav('labs');
    rememberNav('profile');
    rememberNav('labs');
    expect(loadRecentNav()).toEqual(['labs', 'profile']);
    localStorage.setItem(NAV_RECENT_KEY, JSON.stringify(['nope', 42, 'home', 'home', 'training']));
    expect(loadRecentNav()).toEqual(['home', 'training']);
    const many = ['home', 'training', 'health', 'nutrition', 'labs', 'risks', 'pharma', 'support', 'profile'];
    for (const t of many) rememberNav(t as never);
    const list = loadRecentNav();
    expect(list).toHaveLength(NAV_RECENT_MAX);
    expect(list[0]).toBe('profile');
  });

  it('битый JSON не роняет чтение и не ломает запись; clearRecentNav очищает', () => {
    localStorage.setItem(NAV_RECENT_KEY, '{broken');
    expect(loadRecentNav()).toEqual([]);
    rememberNav('notes');
    expect(loadRecentNav()).toEqual(['notes']);
    clearRecentNav();
    expect(loadRecentNav()).toEqual([]);
  });
});
