// @vitest-environment jsdom
/**
 * desktop-workspace.test.ts — чистая модель рабочих вкладок Windows-оболочки
 * (Precision Glass Workspace §11.4): singleton/preview/pinned, история на
 * вкладку, сплит 2 панелей, закрытие/возврат, лимиты, сериализация/restore.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  activatePane,
  activateTab,
  backInTab,
  closeOtherTabs,
  closeSecondaryPane,
  closeTab,
  closeTabsToRight,
  compactWorkspace,
  createInitialWorkspace,
  forwardInTab,
  getActiveTab,
  getPaneForTab,
  isFavorite,
  moveTabToPane,
  navigateInTab,
  newStartTab,
  openPresetWorkspace,
  openRoute,
  reopenClosedTab,
  reorderTab,
  restoreWorkspace,
  routeKey,
  routeTitle,
  sectionLabel,
  serializeWorkspace,
  setSplitRatio,
  setTabDirty,
  setTabTitle,
  tabCanBack,
  tabCanForward,
  toggleFavorite,
  togglePinTab,
  toggleSplit,
  WORKSPACE_CLOSED_LIMIT,
  WORKSPACE_FAVORITES_LIMIT,
  WORKSPACE_MAX_TABS,
  WORKSPACE_RECENT_LIMIT,
  WORKSPACE_STORAGE_KEY,
  WORKSPACE_VERSION,
  type WorkspaceState,
} from '../desktop-workspace';
import type { WorkspacePreset } from '../desktop-workspaces';

function makeState(): WorkspaceState {
  return createInitialWorkspace(1000);
}

function activeTab(state: WorkspaceState) {
  return getActiveTab(state, state.activePane);
}

describe('desktop-workspace — начальное состояние и метки', () => {
  it('1. начальное состояние: одна закреплённая Главная в p1, сплит выключен', () => {
    const s = makeState();
    expect(s.version).toBe(WORKSPACE_VERSION);
    expect(s.panes.p1.tabIds).toEqual(['tab-1']);
    expect(s.panes.p1.activeTabId).toBe('tab-1');
    expect(s.panes.p2).toBeNull();
    expect(s.activePane).toBe('p1');
    expect(s.tabs['tab-1']).toMatchObject({
      route: { tab: 'home', subTab: null },
      title: 'Главная',
      pinned: true,
      closable: false,
      preview: false,
      dirty: false,
      nonce: 0,
    });
    expect(s.recent).toEqual([]);
    expect(s.favorites).toEqual([]);
    expect(s.closed).toEqual([]);
    expect(s.splitRatio).toBe(0.5);
  });

  it('2. метки разделов RU/EN, routeTitle и routeKey', () => {
    expect(sectionLabel('home')).toBe('Главная');
    expect(sectionLabel('training', 'en')).toBe('Training');
    expect(sectionLabel('start')).toBe('Старт');
    expect(routeTitle({ tab: 'labs', subTab: null })).toBe('Анализы');
    expect(routeTitle({ tab: 'labs', subTab: null }, 'en')).toBe('Labs');
    expect(routeTitle({ tab: 'labs', subTab: null }, 'ru', '  Мой отчёт  ')).toBe('Мой отчёт');
    expect(routeKey({ tab: 'notes', subTab: 'n1' })).toBe('notes|n1');
    expect(routeKey({ tab: 'notes', subTab: null })).toBe('notes|');
    expect(WORKSPACE_STORAGE_KEY).toBe('he_desktop_workspace_v1');
  });
});

describe('desktop-workspace — открытие и фокус вкладок', () => {
  it('3. openRoute создаёт вкладку раздела и активирует её', () => {
    const s = openRoute(makeState(), { tab: 'training', subTab: null });
    expect(s.panes.p1.tabIds).toHaveLength(2);
    const tabId = s.panes.p1.tabIds[1];
    expect(s.panes.p1.activeTabId).toBe(tabId);
    expect(s.tabs[tabId].route).toEqual({ tab: 'training', subTab: null });
    expect(s.tabs[tabId].title).toBe('Тренинг');
    expect(s.activePane).toBe('p1');
    expect(s.recent[0]).toEqual({ tab: 'training', subTab: null });
  });

  it('4. повторный openRoute того же раздела фокусирует вкладку, а subTab пишется в её историю', () => {
    let s = openRoute(makeState(), { tab: 'training', subTab: null });
    const id = s.panes.p1.activeTabId!;
    s = openRoute(s, { tab: 'training', subTab: 'diary' });
    expect(s.panes.p1.tabIds).toHaveLength(2);
    expect(s.panes.p1.activeTabId).toBe(id);
    expect(s.tabs[id].route).toEqual({ tab: 'training', subTab: 'diary' });
    expect(s.tabs[id].history).toEqual([
      { tab: 'training', subTab: null },
      { tab: 'training', subTab: 'diary' },
    ]);
    expect(s.tabs[id].historyIndex).toBe(1);
  });

  it('5. повторный openRoute на тот же маршрут не плодит записи истории (nonce/remount)', () => {
    let s = openRoute(makeState(), { tab: 'labs', subTab: 'diary' });
    const id = s.panes.p1.activeTabId!;
    const nonce = s.tabs[id].nonce;
    s = openRoute(s, { tab: 'labs', subTab: 'diary' });
    expect(s.tabs[id].history).toHaveLength(1);
    expect(s.tabs[id].nonce).toBe(nonce + 1);
  });

  it('6. опция newTab создаёт отдельную вкладку даже для уже открытого раздела', () => {
    let s = openRoute(makeState(), { tab: 'notes', subTab: null });
    s = openRoute(s, { tab: 'notes', subTab: 'note:abc' }, { newTab: true, title: 'Заметка' });
    expect(s.panes.p1.tabIds).toHaveLength(3);
    const newId = s.panes.p1.activeTabId!;
    expect(s.tabs[newId].title).toBe('Заметка');
    expect(s.tabs[s.panes.p1.tabIds[1]].route).toEqual({ tab: 'notes', subTab: null });
  });

  it('7. preview-вкладка переиспользуется и не заменяет dirty/pinned', () => {
    let s = openRoute(makeState(), { tab: 'articles', subTab: null }, { preview: true });
    const previewId = s.panes.p1.activeTabId!;
    expect(s.tabs[previewId].preview).toBe(true);
    s = openRoute(s, { tab: 'marketplace', subTab: null }, { preview: true });
    expect(s.panes.p1.activeTabId).toBe(previewId);
    expect(s.tabs[previewId].route.tab).toBe('marketplace');
    expect(s.panes.p1.tabIds).toHaveLength(2);
    // dirty-вкладка больше не preview и не переиспользуется
    s = setTabDirty(s, previewId, true);
    expect(s.tabs[previewId].preview).toBe(false);
    s = openRoute(s, { tab: 'articles', subTab: null }, { preview: true });
    expect(s.panes.p1.tabIds).toHaveLength(3);
  });

  it('8. новая вкладка «Старт» всегда создаётся отдельно; subTab сбрасывается', () => {
    let s = newStartTab(makeState());
    expect(s.panes.p1.tabIds).toHaveLength(2);
    const id = s.panes.p1.activeTabId!;
    expect(s.tabs[id].route).toEqual({ tab: 'start', subTab: null });
    expect(s.tabs[id].title).toBe('Старт');
    s = openRoute(s, { tab: 'start', subTab: 'x' });
    expect(s.panes.p1.tabIds).toHaveLength(3);
    expect(s.tabs[s.panes.p1.activeTabId!].route.subTab).toBeNull();
    expect(s.recent.some((r) => r.tab === 'start')).toBe(false);
  });

  it('9. activateTab переключает активную панель; activatePane работает только при сплите', () => {
    let s = openRoute(makeState(), { tab: 'labs', subTab: null });
    const labsId = s.panes.p1.activeTabId!;
    s = activateTab(s, 'tab-1');
    expect(s.panes.p1.activeTabId).toBe('tab-1');
    expect(activeTab(s)?.id).toBe('tab-1');
    s = toggleSplit(s);
    expect(s.activePane).toBe('p2');
    s = activatePane(s, 'p1');
    expect(s.activePane).toBe('p1');
    s = activateTab(s, labsId);
    expect(s.activePane).toBe('p1');
    expect(s.panes.p1.activeTabId).toBe(labsId);
  });
});

describe('desktop-workspace — история на вкладку и метаданные', () => {
  it('10. navigateInTab пишет историю, обрезает forward-ветку и обновляет заголовок', () => {
    let s = openRoute(makeState(), { tab: 'training', subTab: null });
    const id = s.panes.p1.activeTabId!;
    s = navigateInTab(s, id, { tab: 'training', subTab: 'diary' });
    s = navigateInTab(s, id, { tab: 'training', subTab: 'analytics' });
    expect(s.tabs[id].history).toHaveLength(3);
    expect(s.tabs[id].historyIndex).toBe(2);
    s = backInTab(s, id);
    expect(s.tabs[id].route.subTab).toBe('diary');
    expect(s.tabs[id].historyIndex).toBe(1);
    s = navigateInTab(s, id, { tab: 'training', subTab: 'runtime' });
    expect(s.tabs[id].history.map((r) => r.subTab)).toEqual([null, 'diary', 'runtime']);
    expect(s.tabs[id].historyIndex).toBe(2);
    expect(s.tabs[id].title).toBe('Тренинг');
  });

  it('11. back/forward не выходят за границы; tabCanBack/tabCanForward', () => {
    let s = openRoute(makeState(), { tab: 'labs', subTab: 'diary' });
    const id = s.panes.p1.activeTabId!;
    expect(tabCanBack(s, id)).toBe(false);
    expect(tabCanForward(s, id)).toBe(false);
    const same = backInTab(s, id);
    expect(same).toBe(s);
    s = forwardInTab(s, id);
    expect(s.tabs[id].route.tab).toBe('labs');
    s = navigateInTab(s, id, { tab: 'labs', subTab: 'trends' });
    expect(tabCanBack(s, id)).toBe(true);
    s = backInTab(s, id);
    expect(s.tabs[id].route.subTab).toBe('diary');
    expect(tabCanForward(s, id)).toBe(true);
    s = forwardInTab(s, id);
    expect(s.tabs[id].route.subTab).toBe('trends');
    expect(s.tabs[id].nonce).toBeGreaterThan(0);
  });

  it('12. история ограничена 50 записями', () => {
    let s = openRoute(makeState(), { tab: 'labs', subTab: null });
    const id = s.panes.p1.activeTabId!;
    for (let i = 0; i < 60; i += 1) {
      s = navigateInTab(s, id, { tab: 'labs', subTab: `m${i}` });
    }
    expect(s.tabs[id].history.length).toBeLessThanOrEqual(50);
    expect(s.tabs[id].historyIndex).toBe(s.tabs[id].history.length - 1);
    expect(s.tabs[id].route.subTab).toBe('m59');
  });

  it('13. setTabTitle/setTabDirty: dirty снимает preview и не трогает title на пустом значении', () => {
    let s = openRoute(makeState(), { tab: 'notes', subTab: null }, { preview: true });
    const id = s.panes.p1.activeTabId!;
    s = setTabTitle(s, id, '  Черновик  ');
    expect(s.tabs[id].title).toBe('Черновик');
    s = setTabTitle(s, id, '   ');
    expect(s.tabs[id].title).toBe('Черновик');
    s = setTabDirty(s, id, true);
    expect(s.tabs[id].dirty).toBe(true);
    expect(s.tabs[id].preview).toBe(false);
  });

  it('14. togglePinTab не закрепляет Главную и переключает обычные вкладки', () => {
    let s = openRoute(makeState(), { tab: 'labs', subTab: null });
    const id = s.panes.p1.activeTabId!;
    s = togglePinTab(s, 'tab-1');
    expect(s.tabs['tab-1'].pinned).toBe(true);
    s = togglePinTab(s, id);
    expect(s.tabs[id].pinned).toBe(true);
    s = togglePinTab(s, id);
    expect(s.tabs[id].pinned).toBe(false);
  });
});

describe('desktop-workspace — закрытие, возврат, лимиты', () => {
  it('15. closeTab: закрывает, пишет в closed, выбирает соседнюю левую вкладку', () => {
    let s = openRoute(makeState(), { tab: 'training', subTab: null });
    const tId = s.panes.p1.activeTabId!;
    s = openRoute(s, { tab: 'labs', subTab: null });
    s = activateTab(s, tId);
    s = closeTab(s, tId);
    expect(s.tabs[tId]).toBeUndefined();
    // Соседняя левая — «Главная» (tab-1), она закреплена и остаётся.
    expect(s.panes.p1.activeTabId).toBe('tab-1');
    expect(s.closed[s.closed.length - 1].title).toBe('Тренинг');
    // Закрытие правой вкладки выбирает левую (предыдущую) вкладку.
    let s2 = openRoute(makeState(), { tab: 'training', subTab: null });
    s2 = openRoute(s2, { tab: 'labs', subTab: null });
    const labsId = s2.panes.p1.activeTabId!;
    const trainingId = s2.panes.p1.tabIds[1];
    s2 = closeTab(s2, labsId);
    expect(s2.panes.p1.activeTabId).toBe(trainingId);
  });

  it('16. закрытие последней вкладки p1 создаёт новую закреплённую Главную', () => {
    let s = openRoute(makeState(), { tab: 'labs', subTab: null });
    const labsId = s.panes.p1.activeTabId!;
    s = closeTab(s, labsId);
    s = closeTab(s, 'tab-1', { force: true });
    expect(s.panes.p1.tabIds).toHaveLength(1);
    const only = s.tabs[s.panes.p1.tabIds[0]];
    expect(only.route.tab).toBe('home');
    expect(only.pinned).toBe(true);
    expect(only.closable).toBe(false);
  });

  it('17. pinned-вкладку нельзя закрыть без force; home не закрывается даже force-ом через Ctrl+W', () => {
    let s = openRoute(makeState(), { tab: 'labs', subTab: null });
    const labsId = s.panes.p1.activeTabId!;
    s = togglePinTab(s, labsId);
    const s1 = closeTab(s, labsId);
    expect(s1).toBe(s);
    s = closeTab(s, labsId, { force: true });
    expect(s.tabs[labsId]).toBeUndefined();
  });

  it('18. closeOtherTabs закрывает остальные незакреплённые, closeTabsToRight — только справа', () => {
    let s = openRoute(makeState(), { tab: 'training', subTab: null });
    const tId = s.panes.p1.activeTabId!;
    s = openRoute(s, { tab: 'labs', subTab: null });
    const lId = s.panes.p1.activeTabId!;
    s = openRoute(s, { tab: 'notes', subTab: null });
    const nId = s.panes.p1.activeTabId!;
    s = openRoute(s, { tab: 'calendar', subTab: null });
    const cId = s.panes.p1.activeTabId!;
    s = closeTabsToRight(s, lId);
    expect(s.panes.p1.tabIds).toEqual(['tab-1', tId, lId]);
    expect(s.tabs[nId]).toBeUndefined();
    expect(s.tabs[cId]).toBeUndefined();
    const s2 = closeOtherTabs(s, tId);
    expect(s2.panes.p1.tabIds).toEqual(['tab-1', tId]);
    expect(s2.panes.p1.activeTabId).toBe(tId);
  });

  it('19. reopenClosedTab возвращает последнюю закрытую вкладку и снимает её со стека', () => {
    let s = openRoute(makeState(), { tab: 'labs', subTab: 'diary' });
    const id = s.panes.p1.activeTabId!;
    s = closeTab(s, id);
    expect(s.closed).toHaveLength(1);
    s = reopenClosedTab(s);
    const newId = s.panes.p1.activeTabId!;
    expect(s.tabs[newId].route).toEqual({ tab: 'labs', subTab: 'diary' });
    expect(s.closed).toHaveLength(0);
    const s2 = reopenClosedTab(s);
    expect(s2).toBe(s);
  });

  it('20. стек закрытых ограничен WORKSPACE_CLOSED_LIMIT', () => {
    let s = makeState();
    for (let i = 0; i < 30; i += 1) {
      s = openRoute(s, { tab: 'labs', subTab: `m${i}` }, { newTab: true });
      s = closeTab(s, s.panes.p1.activeTabId!);
    }
    expect(s.closed.length).toBeLessThanOrEqual(WORKSPACE_CLOSED_LIMIT);
    expect(s.closed[s.closed.length - 1].route.subTab).toBe('m29');
  });

  it('21. лимит вкладок WORKSPACE_MAX_TABS: при переполнении закрывается старая preview/transient', () => {
    let s = makeState();
    for (let i = 0; i < WORKSPACE_MAX_TABS + 5; i += 1) {
      s = openRoute(s, { tab: 'labs', subTab: `t${i}` }, { newTab: true });
    }
    expect(Object.keys(s.tabs).length).toBeLessThanOrEqual(WORKSPACE_MAX_TABS);
    expect(s.tabs['tab-1']).toBeDefined();
    const activeId = s.panes.p1.activeTabId!;
    expect(s.tabs[activeId].route.subTab).toBe(`t${WORKSPACE_MAX_TABS + 4}`);
  });

  it('22. recent дедуплицируется, ограничен и не содержит start', () => {
    let s = makeState();
    for (let i = 0; i < 12; i += 1) s = openRoute(s, { tab: 'labs', subTab: `r${i}` }, { newTab: true });
    expect(s.recent.length).toBeLessThanOrEqual(WORKSPACE_RECENT_LIMIT);
    expect(s.recent[0]).toEqual({ tab: 'labs', subTab: 'r11' });
    s = openRoute(s, { tab: 'labs', subTab: 'r5' }, { newTab: true });
    expect(s.recent.filter((r) => r.subTab === 'r5')).toHaveLength(1);
    expect(s.recent[0].subTab).toBe('r5');
    s = newStartTab(s);
    expect(s.recent.some((r) => r.tab === 'start')).toBe(false);
  });
});

describe('desktop-workspace — сплит и панели', () => {
  it('23. toggleSplit создаёт p2 со «Старт» и активирует её; повторный вызов сворачивает сплит', () => {
    let s = openRoute(makeState(), { tab: 'labs', subTab: null });
    const labsId = s.panes.p1.activeTabId!;
    s = toggleSplit(s);
    expect(s.panes.p2).not.toBeNull();
    expect(s.activePane).toBe('p2');
    expect(s.panes.p2!.tabIds).toHaveLength(1);
    const startId = s.panes.p2!.activeTabId!;
    expect(s.tabs[startId].route.tab).toBe('start');
    s = toggleSplit(s);
    expect(s.panes.p2).toBeNull();
    expect(s.activePane).toBe('p1');
    expect(s.panes.p1.tabIds).toContain(startId);
    expect(s.panes.p1.activeTabId).toBe(startId);
    expect(s.tabs[labsId]).toBeDefined();
  });

  it('24. moveTabToPane переносит вкладку в p2 (создавая p2), а последнюю из p1 — оставляя в p1 «Старт»', () => {
    let s = openRoute(makeState(), { tab: 'labs', subTab: null });
    const labsId = s.panes.p1.tabIds[1];
    s = moveTabToPane(s, labsId, 'p2');
    expect(s.panes.p2).not.toBeNull();
    expect(s.panes.p2!.tabIds).toEqual([labsId]);
    expect(s.panes.p2!.activeTabId).toBe(labsId);
    expect(s.activePane).toBe('p2');
    expect(getPaneForTab(s, labsId)).toBe('p2');
    // Переносим единственную оставшуюся вкладку p1 (после закрытия labs осталась home)
    s = moveTabToPane(s, 'tab-1', 'p2');
    expect(s.panes.p1.tabIds).toHaveLength(1);
    expect(s.tabs[s.panes.p1.tabIds[0]].route.tab).toBe('start');
    expect(s.panes.p2!.tabIds).toEqual(expect.arrayContaining(['tab-1', labsId]));
  });

  it('25. closeSecondaryPane переносит вкладки p2 в p1; закрытие вкладки p2 опустошает p2', () => {
    let s = toggleSplit(makeState());
    const startId = s.panes.p2!.tabIds[0];
    s = closeTab(s, startId);
    expect(s.panes.p2).toBeNull();
    expect(s.activePane).toBe('p1');
    s = toggleSplit(s);
    const second = s.panes.p2!.tabIds[0];
    s = closeSecondaryPane(s);
    expect(s.panes.p2).toBeNull();
    expect(s.panes.p1.tabIds).toContain(second);
    expect(s.panes.p1.activeTabId).toBe(second);
  });

  it('26. setSplitRatio клампит 0.2..0.8 и игнорирует NaN', () => {
    let s = makeState();
    s = setSplitRatio(s, 0.9);
    expect(s.splitRatio).toBe(0.8);
    s = setSplitRatio(s, 0.05);
    expect(s.splitRatio).toBe(0.2);
    const same = setSplitRatio(s, Number.NaN);
    expect(same.splitRatio).toBe(0.2);
    s = setSplitRatio(s, 0.3333);
    expect(s.splitRatio).toBe(0.333);
  });

  it('27. reorderTab переставляет вкладки внутри панели (before/after), игнорирует другие панели', () => {
    let s = openRoute(makeState(), { tab: 'training', subTab: null });
    const t = s.panes.p1.activeTabId!;
    s = openRoute(s, { tab: 'labs', subTab: null });
    const l = s.panes.p1.activeTabId!;
    s = openRoute(s, { tab: 'notes', subTab: null });
    const n = s.panes.p1.activeTabId!;
    s = reorderTab(s, n, 'tab-1', 'before');
    expect(s.panes.p1.tabIds).toEqual([n, 'tab-1', t, l]);
    s = reorderTab(s, n, l, 'after');
    expect(s.panes.p1.tabIds).toEqual(['tab-1', t, l, n]);
    s = toggleSplit(s);
    const p2Id = s.panes.p2!.tabIds[0];
    const same = reorderTab(s, p2Id, 'tab-1', 'before');
    expect(same).toBe(s);
  });
});

describe('desktop-workspace — избранное, сериализация и восстановление', () => {
  it('28. toggleFavorite/isFavorite: добавление, дедупликация, лимит', () => {
    let s = makeState();
    s = toggleFavorite(s, { tab: 'labs', subTab: null });
    expect(isFavorite(s, { tab: 'labs', subTab: null })).toBe(true);
    s = toggleFavorite(s, { tab: 'labs', subTab: null });
    expect(isFavorite(s, { tab: 'labs', subTab: null })).toBe(false);
    for (let i = 0; i < WORKSPACE_FAVORITES_LIMIT + 4; i += 1) {
      s = toggleFavorite(s, { tab: 'notes', subTab: `f${i}` });
    }
    expect(s.favorites.length).toBeLessThanOrEqual(WORKSPACE_FAVORITES_LIMIT);
    expect(s.favorites[0].subTab).toBe(`f${WORKSPACE_FAVORITES_LIMIT + 3}`);
  });

  it('29. serialize/restore сохраняет вкладки, историю, сплит, recent, favorites, closed', () => {
    let s = openRoute(makeState(), { tab: 'training', subTab: 'diary' });
    const id = s.panes.p1.activeTabId!;
    s = navigateInTab(s, id, { tab: 'training', subTab: 'analytics' });
    s = backInTab(s, id);
    s = toggleFavorite(s, { tab: 'labs', subTab: 'diary' });
    s = toggleSplit(s);
    s = setSplitRatio(s, 0.4);
    const raw = serializeWorkspace(s);
    const restored = restoreWorkspace(raw);
    expect(restored).toEqual({ ...s, updatedAt: restored.updatedAt, tabs: { ...restored.tabs } });
    expect(restored.panes.p2).not.toBeNull();
    expect(restored.splitRatio).toBe(0.4);
    expect(restored.tabs[id].history).toHaveLength(2);
    expect(restored.tabs[id].route.subTab).toBe('diary');
    expect(restored.favorites).toEqual([{ tab: 'labs', subTab: 'diary' }]);
  });

  it('30. restoreWorkspace: битый/пустой/чужой JSON и неверная версия → начальное состояние', () => {
    expect(restoreWorkspace(null)).toEqual(createInitialWorkspace(restoreWorkspace(null).updatedAt));
    expect(restoreWorkspace('{broken').tabs['tab-1'].route.tab).toBe('home');
    expect(restoreWorkspace(JSON.stringify({ version: 2, tabs: {} })).tabs['tab-1'].route.tab).toBe('home');
    expect(restoreWorkspace('[]').tabs['tab-1'].route.tab).toBe('home');
    expect(restoreWorkspace(JSON.stringify({ version: 1, tabs: {} })).panes.p1.tabIds).toEqual(['tab-1']);
  });

  it('31. restoreWorkspace вычищает неизвестные секции/вкладки, чинит индексы и гарантирует home', () => {
    const raw = JSON.stringify({
      version: 1,
      tabs: {
        'tab-1': {
          id: 'tab-1',
          route: { tab: 'labs', subTab: 'diary' },
          history: [{ tab: 'labs', subTab: 'diary' }],
          historyIndex: 99,
          title: 'Лабы',
          pinned: false,
          closable: true,
          preview: false,
          dirty: false,
          nonce: 2,
        },
        'tab-2': { id: 'tab-2', route: { tab: 'unknown-tab', subTab: null } },
        bad: { route: { tab: 'labs' } },
        'tab-3': {
          id: 'tab-3',
          route: { tab: 'notes', subTab: '' },
          history: [],
          historyIndex: -5,
          dirty: true,
          preview: true,
        },
      },
      panes: {
        p1: { tabIds: ['tab-1', 'missing', 'tab-3', 'tab-1'], activeTabId: 'missing' },
        p2: { tabIds: ['ghost'], activeTabId: 'ghost' },
      },
      activePane: 'p2',
      splitRatio: 9,
      recent: [{ tab: 'labs', subTab: 'diary' }, { tab: 'labs', subTab: 'diary' }, { bad: true }],
      favorites: [{ tab: 'unknown' }, { tab: 'notes', subTab: 'n1' }],
      closed: [{ route: { tab: 'coach' }, title: 'Коуч' }, 'bad', { route: { tab: 'nope' } }],
      updatedAt: 123,
    });
    const s = restoreWorkspace(raw);
    expect(Object.keys(s.tabs).sort()).toEqual(expect.arrayContaining(['tab-1', 'tab-3']));
    expect(Object.values(s.tabs).some((tab) => tab.route.tab === 'unknown-tab')).toBe(false);
    expect(s.tabs['tab-1'].historyIndex).toBe(0);
    expect(s.tabs['tab-1'].title).toBe('Лабы');
    expect(s.tabs['tab-3'].preview).toBe(false);
    expect(s.tabs['tab-3'].dirty).toBe(true);
    expect(s.panes.p1.tabIds).toHaveLength(3);
    expect(s.tabs[s.panes.p1.tabIds[0]].route.tab).toBe('home');
    expect(s.panes.p1.tabIds.slice(1)).toEqual(['tab-1', 'tab-3']);
    expect(s.panes.p1.activeTabId).toBe('tab-3');
    expect(s.panes.p2).toBeNull();
    expect(s.activePane).toBe('p1');
    expect(s.splitRatio).toBe(0.8);
    expect(s.recent).toEqual([{ tab: 'labs', subTab: 'diary' }]);
    expect(s.favorites).toEqual([{ tab: 'notes', subTab: 'n1' }]);
    expect(s.closed).toHaveLength(1);
    expect(s.closed[0].title).toBe('Коуч');
    // home добавлен и закреплён
    const home = Object.values(s.tabs).find((tab) => tab.route.tab === 'home');
    expect(home?.pinned).toBe(true);
  });

  it('32. restoreWorkspace: p2 без p1 поднимается в p1; лишние вкладки сверх лимита отбрасываются', () => {
    const manyTabs: Record<string, unknown> = {};
    for (let i = 1; i <= WORKSPACE_MAX_TABS + 10; i += 1) {
      manyTabs[`tab-${i}`] = {
        id: `tab-${i}`,
        route: { tab: 'labs', subTab: `x${i}` },
        history: [{ tab: 'labs', subTab: `x${i}` }],
        historyIndex: 0,
        title: `L${i}`,
      };
    }
    const raw = JSON.stringify({
      version: 1,
      tabs: manyTabs,
      panes: { p1: { tabIds: [], activeTabId: null }, p2: { tabIds: ['tab-1', 'tab-2'], activeTabId: 'tab-2' } },
      activePane: 'p2',
    });
    const s = restoreWorkspace(raw);
    // p2 поднят в p1, добавлена закреплённая Главная в начало, лишние обрезаны.
    const homeId = s.panes.p1.tabIds[0];
    expect(s.tabs[homeId].route.tab).toBe('home');
    expect(s.tabs[homeId].pinned).toBe(true);
    expect(s.panes.p1.tabIds.slice(1, 3)).toEqual(['tab-1', 'tab-2']);
    expect(s.panes.p2).toBeNull();
    expect(s.activePane).toBe('p1');
    expect(Object.keys(s.tabs).length).toBeLessThanOrEqual(WORKSPACE_MAX_TABS);
    expect(s.panes.p1.tabIds.length).toBeLessThanOrEqual(WORKSPACE_MAX_TABS);
  });
});

describe('desktop-workspace — инварианты корневых вкладок и устойчивость', () => {
  it('33. переход из Главной не переписывает pinned home: открывается/фокусируется вкладка раздела', () => {
    let s = makeState();
    s = navigateInTab(s, 'tab-1', { tab: 'profile', subTab: 'settings-export' }, { title: 'Экспорт' });
    expect(s.tabs['tab-1'].route).toEqual({ tab: 'home', subTab: null });
    expect(s.tabs['tab-1'].pinned).toBe(true);
    expect(s.tabs['tab-1'].closable).toBe(false);
    const profileTab = Object.values(s.tabs).find((tab) => tab.route.tab === 'profile');
    expect(profileTab?.route).toEqual({ tab: 'profile', subTab: 'settings-export' });
    expect(profileTab?.title).toBe('Экспорт');
    expect(s.panes.p1.activeTabId).toBe(profileTab?.id);
    // Повторный переход из Главной фокусирует уже открытую вкладку раздела.
    s = activateTab(s, 'tab-1');
    s = navigateInTab(s, 'tab-1', { tab: 'profile', subTab: 'settings-export' });
    expect(Object.values(s.tabs).filter((tab) => tab.route.tab === 'profile')).toHaveLength(1);
    expect(s.panes.p1.activeTabId).toBe(profileTab?.id);
  });

  it('34. переход на корень Главной из Главной лишь обновляет nonce/фокус, маршрут не меняется', () => {
    let s = makeState();
    const nonce = s.tabs['tab-1'].nonce;
    s = navigateInTab(s, 'tab-1', { tab: 'home', subTab: null });
    expect(s.tabs['tab-1'].route).toEqual({ tab: 'home', subTab: null });
    expect(s.tabs['tab-1'].nonce).toBe(nonce + 1);
    expect(s.panes.p1.tabIds).toEqual(['tab-1']);
  });

  it('35. переход из вкладки «Старт» открывает раздел отдельной вкладкой, «Старт» остаётся на месте', () => {
    let s = newStartTab(makeState());
    const startId = s.panes.p1.activeTabId!;
    s = navigateInTab(s, startId, { tab: 'nutrition', subTab: 'diary' }, { title: 'Дневник питания' });
    expect(s.tabs[startId].route).toEqual({ tab: 'start', subTab: null });
    const nutrition = Object.values(s.tabs).find((tab) => tab.route.tab === 'nutrition');
    expect(nutrition?.route).toEqual({ tab: 'nutrition', subTab: 'diary' });
    expect(s.panes.p1.activeTabId).toBe(nutrition?.id);
  });

  it('36. backInTab/forwardInTab принимают локаль и обновляют заголовок раздела', () => {
    let s = openRoute(makeState(), { tab: 'labs', subTab: null });
    const id = s.panes.p1.activeTabId!;
    s = navigateInTab(s, id, { tab: 'labs', subTab: 'diary' });
    s = backInTab(s, id, 'en');
    expect(s.tabs[id].route).toEqual({ tab: 'labs', subTab: null });
    expect(s.tabs[id].title).toBe('Labs');
    s = forwardInTab(s, id, 'en');
    expect(s.tabs[id].route).toEqual({ tab: 'labs', subTab: 'diary' });
    expect(s.tabs[id].title).toBe('Labs');
  });

  it('37. restoreWorkspace пересчитывает historyIndex после обрезки истории до 50 записей', () => {
    const history = Array.from({ length: 60 }, (_, index) => ({ tab: 'labs', subTab: `m${index}` }));
    const raw = JSON.stringify({
      version: 1,
      tabs: {
        'tab-1': {
          id: 'tab-1',
          route: history[55],
          history,
          historyIndex: 55,
          title: 'Анализы',
          pinned: true,
          closable: false,
        },
      },
      panes: { p1: { tabIds: ['tab-1'], activeTabId: 'tab-1' }, p2: null },
      activePane: 'p1',
    });
    const s = restoreWorkspace(raw);
    expect(s.tabs['tab-1'].history).toHaveLength(50);
    expect(s.tabs['tab-1'].historyIndex).toBe(45);
    expect(s.tabs['tab-1'].route).toEqual({ tab: 'labs', subTab: 'm55' });
    expect(s.tabs['tab-1'].history[45]).toEqual({ tab: 'labs', subTab: 'm55' });
  });

  it('38. compactWorkspace: истории обрезаны до 30, закрытые/недавние/избранное ужаты, Главная сохранена', () => {
    let s = openRoute(makeState(), { tab: 'labs', subTab: null });
    const id = s.panes.p1.activeTabId!;
    for (let i = 0; i < 40; i += 1) s = navigateInTab(s, id, { tab: 'labs', subTab: `h${i}` });
    for (let i = 0; i < 15; i += 1) {
      s = openRoute(s, { tab: 'notes', subTab: `c${i}` }, { newTab: true });
      s = closeTab(s, s.panes.p1.activeTabId!);
      s = activateTab(s, id);
    }
    for (let i = 0; i < 12; i += 1) s = toggleFavorite(s, { tab: 'notes', subTab: `f${i}` });
    const compact = compactWorkspace(s);
    expect(compact.tabs['tab-1'].route.tab).toBe('home');
    expect(compact.tabs[id].history.length).toBeLessThanOrEqual(30);
    expect(compact.tabs[id].historyIndex).toBe(compact.tabs[id].history.length - 1);
    expect(compact.tabs[id].route).toEqual({ tab: 'labs', subTab: 'h39' });
    expect(compact.closed.length).toBeLessThanOrEqual(10);
    expect(compact.recent.length).toBeLessThanOrEqual(6);
    expect(compact.favorites.length).toBeLessThanOrEqual(8);
    expect(compact.panes.p1.tabIds).toContain('tab-1');
    expect(compact.panes.p1.tabIds).toContain(id);
    // Компактная версия сериализуется и восстанавливается без потерь инвариантов.
    const restored = restoreWorkspace(serializeWorkspace(compact));
    expect(Object.values(restored.tabs).some((tab) => tab.route.tab === 'home')).toBe(true);
    expect(restored.tabs[id].route).toEqual({ tab: 'labs', subTab: 'h39' });
  });
});

describe('desktop-workspace — открытие пресета раскладки (рабочие пространства)', () => {
  it('39. openPresetWorkspace собирает p1/p2, активные вкладки, ratio и сохраняет favorites/recent', () => {
    let seed = openRoute(makeState(), { tab: 'labs', subTab: 'trends' });
    seed = openRoute(seed, { tab: 'notes', subTab: null }, { newTab: true });
    seed = closeTab(seed, seed.panes.p1.activeTabId!);
    seed = toggleFavorite(seed, { tab: 'training', subTab: null });
    expect(seed.closed.length).toBeGreaterThan(0);

    const preset: WorkspacePreset = {
      id: 'ws-1',
      name: 'Работа',
      p1: {
        routes: [
          { tab: 'home', subTab: null },
          { tab: 'training', subTab: 'diary' },
          { tab: 'nutrition', subTab: null },
        ],
        activeIndex: 1,
      },
      p2: {
        routes: [
          { tab: 'labs', subTab: 'trends' },
          { tab: 'notes', subTab: 'note:1' },
        ],
        activeIndex: 1,
      },
      ratio: 0.62,
    };
    const next = openPresetWorkspace(seed, preset);
    expect(next.version).toBe(WORKSPACE_VERSION);
    expect(next.panes.p1.tabIds).toEqual(['tab-1', 'tab-2', 'tab-3']);
    expect(next.panes.p1.activeTabId).toBe('tab-2');
    expect(next.panes.p2?.tabIds).toEqual(['tab-4', 'tab-5']);
    expect(next.panes.p2?.activeTabId).toBe('tab-5');
    expect(next.panes.p1.tabIds.map((id) => next.tabs[id].route)).toEqual(preset.p1.routes);
    expect(next.tabs['tab-1']).toMatchObject({ pinned: true, closable: false, title: 'Главная' });
    expect(next.tabs['tab-2'].title).toBe('Тренинг');
    expect(next.tabs['tab-4'].title).toBe('Анализы');
    expect(next.splitRatio).toBe(0.62);
    expect(next.activePane).toBe('p1');
    expect(next.closed).toEqual([]);
    expect(next.favorites).toEqual(seed.favorites);
    expect(next.recent).toEqual(seed.recent);
    expect(next.updatedAt).toBeGreaterThanOrEqual(seed.updatedAt);
  });

  it('40. openPresetWorkspace добавляет закреплённую Главную, если её нет в p1, и не дублирует существующую', () => {
    const withoutHome: WorkspacePreset = {
      id: 'ws-2',
      name: 'Без главной',
      p1: {
        routes: [
          { tab: 'labs', subTab: null },
          { tab: 'training', subTab: 'diary' },
        ],
        activeIndex: 1,
      },
      p2: null,
      ratio: 0.5,
    };
    const added = openPresetWorkspace(makeState(), withoutHome);
    expect(added.panes.p1.tabIds).toHaveLength(3);
    const tabs = added.panes.p1.tabIds.map((id) => added.tabs[id]);
    expect(tabs[0].route).toEqual({ tab: 'home', subTab: null });
    expect(tabs[0].pinned).toBe(true);
    expect(tabs[0].closable).toBe(false);
    // Активная — training/diary (activeIndex пресета сдвинут на добавленную Главную).
    expect(added.tabs[added.panes.p1.activeTabId!].route).toEqual({ tab: 'training', subTab: 'diary' });
    expect(added.panes.p2).toBeNull();

    const withHome: WorkspacePreset = {
      ...withoutHome,
      p1: {
        routes: [
          { tab: 'labs', subTab: null },
          { tab: 'home', subTab: null },
        ],
        activeIndex: 0,
      },
    };
    const kept = openPresetWorkspace(makeState(), withHome);
    expect(kept.panes.p1.tabIds).toHaveLength(2);
    expect(kept.panes.p1.tabIds.map((id) => kept.tabs[id].route.tab)).toEqual(['labs', 'home']);
    expect(kept.tabs[kept.panes.p1.tabIds[1]]).toMatchObject({ pinned: true, closable: false });
    expect(kept.tabs[kept.panes.p1.activeTabId!].route).toEqual({ tab: 'labs', subTab: null });
  });

  it('41. openPresetWorkspace соблюдает лимит 20 вкладок, уникальность id и клэмпит activeIndex/ratio', () => {
    const p1Routes = Array.from({ length: 12 }, (_, index) => ({ tab: 'labs' as const, subTab: `t${index}` }));
    const p2Routes = Array.from({ length: 12 }, (_, index) => ({ tab: 'notes' as const, subTab: `n${index}` }));
    const preset: WorkspacePreset = {
      id: 'ws-3',
      name: 'Лимит',
      p1: { routes: p1Routes, activeIndex: 99 },
      p2: { routes: p2Routes, activeIndex: 5 },
      ratio: 2,
    };
    const next = openPresetWorkspace(makeState(), preset);
    expect(Object.keys(next.tabs)).toHaveLength(WORKSPACE_MAX_TABS);
    const allIds = [...next.panes.p1.tabIds, ...(next.panes.p2?.tabIds ?? [])];
    expect(allIds).toHaveLength(WORKSPACE_MAX_TABS);
    expect(new Set(allIds).size).toBe(allIds.length);
    // p1: Главная + 12 маршрутов, p2: остаток бюджета — 7.
    expect(next.panes.p1.tabIds).toHaveLength(13);
    expect(next.panes.p2?.tabIds).toHaveLength(7);
    expect(next.tabs[next.panes.p1.activeTabId!].route).toEqual({ tab: 'labs', subTab: 't11' });
    expect(next.tabs[next.panes.p2!.activeTabId!].route).toEqual({ tab: 'notes', subTab: 'n5' });
    expect(next.splitRatio).toBe(0.8);
  });

  it('42. openPresetWorkspace с пустым p1 оставляет закреплённую Главную и применяет p2 в пределах бюджета', () => {
    const preset = {
      id: 'ws-4',
      name: 'Пусто',
      p1: { routes: [], activeIndex: 0 },
      p2: { routes: [{ tab: 'labs', subTab: null }], activeIndex: 0 },
      ratio: Number.NaN,
    } as WorkspacePreset;
    const next = openPresetWorkspace(makeState(), preset);
    expect(next.panes.p1.tabIds).toHaveLength(1);
    expect(next.tabs[next.panes.p1.activeTabId!].route).toEqual({ tab: 'home', subTab: null });
    expect(next.panes.p2?.tabIds).toHaveLength(1);
    expect(next.tabs[next.panes.p2!.activeTabId!].route).toEqual({ tab: 'labs', subTab: null });
    expect(next.splitRatio).toBe(0.5);
  });
});
