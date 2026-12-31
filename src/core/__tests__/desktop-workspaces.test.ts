import { describe, expect, it } from 'vitest';
import { createInitialWorkspace, openRoute } from '../desktop-workspace';
import {
  MAX_WORKSPACE_PRESETS,
  WORKSPACES_STORAGE_KEY,
  captureWorkspacePreset,
  loadWorkspacePresets,
  makeWorkspacePresetId,
  normalizeWorkspacePreset,
  presetPaneRoutes,
  removeWorkspacePreset,
  renameWorkspacePreset,
  saveWorkspacePresets,
  upsertWorkspacePreset,
  type WorkspacePreset,
} from '../desktop-workspaces';

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

function buildState() {
  let state = createInitialWorkspace(1000);
  state = openRoute(state, { tab: 'labs', subTab: null });
  state = openRoute(state, { tab: 'notes', subTab: 'note:42' }, { newTab: true, title: 'Заметка' });
  return state;
}

describe('desktop-workspaces — пресеты раскладки', () => {
  it('1. captureWorkspacePreset снимает вкладки/активную/сплит и пропускает «Старт»', () => {
    const state = buildState();
    const preset = captureWorkspacePreset(state, '  Разбор   анализов ', 'ws-1');
    expect(preset).not.toBeNull();
    expect(preset?.name).toBe('Разбор анализов');
    expect(preset?.p1.routes.map((r) => r.tab)).toEqual(['home', 'labs', 'notes']);
    expect(preset?.p1.routes[2].subTab).toBe('note:42');
    expect(preset?.p1.activeIndex).toBe(2);
    expect(preset?.p2).toBeNull();
    expect(preset?.ratio).toBeGreaterThanOrEqual(0.2);
    expect(preset?.ratio).toBeLessThanOrEqual(0.8);
    expect(captureWorkspacePreset(state, '   ', 'ws-2')).toBeNull();
  });

  it('2. normalizeWorkspacePreset отбрасывает битые маршруты/пустые панели и клэмпит ratio', () => {
    const raw = {
      id: 'p',
      name: 'A',
      ratio: 9,
      p1: {
        routes: [
          { tab: 'labs', subTab: null },
          { tab: 'nope', subTab: null },
          { tab: 'notes', subTab: '  ' },
        ],
        activeIndex: 99,
      },
      p2: { routes: [{ tab: 'bad' }], activeIndex: 0 },
    };
    const preset = normalizeWorkspacePreset(raw);
    expect(preset).not.toBeNull();
    expect(preset?.p1.routes).toEqual([
      { tab: 'labs', subTab: null },
      { tab: 'notes', subTab: null },
    ]);
    expect(preset?.p1.activeIndex).toBe(1);
    expect(preset?.p2).toBeNull();
    expect(preset?.ratio).toBe(0.8);
    expect(normalizeWorkspacePreset({ ...raw, id: '' })).toBeNull();
    expect(normalizeWorkspacePreset({ ...raw, p1: { routes: [] } })).toBeNull();
  });

  it('3. save/load: кольцо через хранилище, валидация, лимит 20 и уникальность id', () => {
    const storage = memoryStorage();
    const base = captureWorkspacePreset(buildState(), 'База', 'ws-0') as WorkspacePreset;
    let items: WorkspacePreset[] = [];
    for (let i = 0; i < MAX_WORKSPACE_PRESETS + 5; i += 1) {
      items = upsertWorkspacePreset(items, { ...base, id: `ws-${i}`, name: `Пресет ${i}` });
    }
    expect(items).toHaveLength(MAX_WORKSPACE_PRESETS);
    saveWorkspacePresets({ version: 1, items }, storage);
    expect(storage.data.has(WORKSPACES_STORAGE_KEY)).toBe(true);
    const loaded = loadWorkspacePresets(storage);
    expect(loaded.items).toHaveLength(MAX_WORKSPACE_PRESETS);
    expect(loaded.items[0].id).toBe('ws-24');
    expect(loaded.items[loaded.items.length - 1].id).toBe('ws-5');
    storage.setItem(WORKSPACES_STORAGE_KEY, '{not json');
    expect(loadWorkspacePresets(storage).items).toEqual([]);
    storage.setItem(
      WORKSPACES_STORAGE_KEY,
      JSON.stringify({ items: [{ id: 'x' }, { ...base, id: 'dup' }, { ...base, id: 'dup' }] }),
    );
    expect(loadWorkspacePresets(storage).items.map((p) => p.id)).toEqual(['dup']);
  });

  it('4. rename/remove/makeId/presetPaneRoutes', () => {
    const preset = captureWorkspacePreset(buildState(), 'Работа', 'ws-a') as WorkspacePreset;
    const renamed = renameWorkspacePreset([preset], 'ws-a', '  Новое имя ');
    expect(renamed[0].name).toBe('Новое имя');
    expect(renameWorkspacePreset([preset], 'ws-a', ' ')[0].name).toBe('Работа');
    expect(removeWorkspacePreset([preset, { ...preset, id: 'ws-b' }], 'ws-a').map((p) => p.id)).toEqual(['ws-b']);
    const id = makeWorkspacePresetId([{ ...preset, id: 'ws-m' }], 123456);
    expect(id).not.toBe('ws-m');
    expect(id.startsWith('ws-')).toBe(true);
    expect(presetPaneRoutes(preset, 'p1')).toEqual(preset.p1.routes);
    expect(presetPaneRoutes(preset, 'p2')).toEqual([]);
  });

  it('5. сплит-пресет: вкладки второй панели и её активная вкладка сохраняются', () => {
    let state = buildState();
    state = {
      ...state,
      panes: {
        p1: state.panes.p1,
        p2: { id: 'p2', tabIds: ['t-p2'], activeTabId: 't-p2' },
      },
      tabs: {
        ...state.tabs,
        't-p2': {
          ...(Object.values(state.tabs)[0] as (typeof state.tabs)[string]),
          id: 't-p2',
          route: { tab: 'articles', subTab: null },
          title: 'Статьи',
        },
      },
      splitRatio: 0.42,
    };
    const preset = captureWorkspacePreset(state, 'Сплит', 'ws-s') as WorkspacePreset;
    expect(preset.p2?.routes).toEqual([{ tab: 'articles', subTab: null }]);
    expect(preset.p2?.activeIndex).toBe(0);
    expect(preset.ratio).toBe(0.42);
  });
});
