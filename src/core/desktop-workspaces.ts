/**
 * desktop-workspaces.ts — рабочие пространства (пресеты раскладки) Windows-
 * версии (план 3.0 §6.5): сохраняют набор вкладок панелей p1/p2, активную
 * вкладку каждой панели и долю сплита. Чистые функции + безопасное чтение
 * `he_desktop_workspaces_v1` (валидация каждой записи, лимит 20 пресетов).
 */

import {
  WORKSPACE_SECTIONS,
  WORKSPACE_SPLIT_DEFAULT,
  WORKSPACE_SPLIT_MAX,
  WORKSPACE_SPLIT_MIN,
  isWorkspaceSection,
  type WorkspaceRoute,
  type WorkspaceState,
} from './desktop-workspace';

export const WORKSPACES_STORAGE_KEY = 'he_desktop_workspaces_v1';
export const WORKSPACES_VERSION = 1;
export const MAX_WORKSPACE_PRESETS = 20;
export const MAX_PRESET_NAME = 48;
export const MAX_PRESET_TABS_PER_PANE = 12;
const MAX_SUBTAB_LEN = 120;
const MAX_ID_LEN = 64;

export interface WorkspacePresetPane {
  routes: WorkspaceRoute[];
  activeIndex: number;
}

export interface WorkspacePreset {
  id: string;
  name: string;
  p1: WorkspacePresetPane;
  p2: WorkspacePresetPane | null;
  ratio: number;
}

export interface WorkspacePresetsState {
  version: number;
  items: WorkspacePreset[];
}

type WorkspaceStorage = Pick<Storage, 'getItem' | 'setItem'>;

function safeStorage(storage?: WorkspaceStorage | null): WorkspaceStorage | null {
  if (storage) return storage;
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function clampRatio(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : WORKSPACE_SPLIT_DEFAULT;
  return Math.min(WORKSPACE_SPLIT_MAX, Math.max(WORKSPACE_SPLIT_MIN, Math.round(n * 1000) / 1000));
}

export function normalizePresetName(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, MAX_PRESET_NAME);
}

export function normalizePresetRoute(value: unknown): WorkspaceRoute | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as { tab?: unknown; subTab?: unknown };
  if (!isWorkspaceSection(raw.tab)) return null;
  let subTab: string | null = null;
  if (typeof raw.subTab === 'string') {
    const trimmed = raw.subTab.trim();
    subTab = trimmed ? trimmed.slice(0, MAX_SUBTAB_LEN) : null;
  }
  return { tab: raw.tab, subTab };
}

function normalizePane(value: unknown): WorkspacePresetPane | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as { routes?: unknown; activeIndex?: unknown };
  if (!Array.isArray(raw.routes)) return null;
  const routes: WorkspaceRoute[] = [];
  for (const item of raw.routes) {
    const route = normalizePresetRoute(item);
    if (!route) continue;
    routes.push(route);
    if (routes.length >= MAX_PRESET_TABS_PER_PANE) break;
  }
  if (routes.length === 0) return null;
  const indexRaw = typeof raw.activeIndex === 'number' && Number.isFinite(raw.activeIndex) ? raw.activeIndex : 0;
  const activeIndex = Math.min(routes.length - 1, Math.max(0, Math.round(indexRaw)));
  return { routes, activeIndex };
}

export function normalizeWorkspacePreset(value: unknown): WorkspacePreset | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as { id?: unknown; name?: unknown; p1?: unknown; p2?: unknown; ratio?: unknown };
  const id = typeof raw.id === 'string' ? raw.id.trim().slice(0, MAX_ID_LEN) : '';
  const name = normalizePresetName(raw.name);
  const p1 = normalizePane(raw.p1);
  if (!id || !name || !p1) return null;
  const p2 = raw.p2 == null ? null : normalizePane(raw.p2);
  return { id, name, p1, p2, ratio: clampRatio(raw.ratio) };
}

function emptyState(): WorkspacePresetsState {
  return { version: WORKSPACES_VERSION, items: [] };
}

export function loadWorkspacePresets(storage?: WorkspaceStorage | null): WorkspacePresetsState {
  const store = safeStorage(storage);
  if (!store) return emptyState();
  try {
    const raw = store.getItem(WORKSPACES_STORAGE_KEY);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw) as { version?: unknown; items?: unknown };
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.items)) return emptyState();
    const items: WorkspacePreset[] = [];
    const seen = new Set<string>();
    for (const item of parsed.items) {
      const preset = normalizeWorkspacePreset(item);
      if (!preset || seen.has(preset.id)) continue;
      seen.add(preset.id);
      items.push(preset);
      if (items.length >= MAX_WORKSPACE_PRESETS) break;
    }
    return { version: WORKSPACES_VERSION, items };
  } catch {
    return emptyState();
  }
}

export function saveWorkspacePresets(
  state: WorkspacePresetsState,
  storage?: WorkspaceStorage | null,
): WorkspacePresetsState {
  const items: WorkspacePreset[] = [];
  const seen = new Set<string>();
  for (const item of Array.isArray(state?.items) ? state.items : []) {
    const preset = normalizeWorkspacePreset(item);
    if (!preset || seen.has(preset.id)) continue;
    seen.add(preset.id);
    items.push(preset);
    if (items.length >= MAX_WORKSPACE_PRESETS) break;
  }
  const next: WorkspacePresetsState = { version: WORKSPACES_VERSION, items };
  const store = safeStorage(storage);
  if (store) {
    try {
      store.setItem(WORKSPACES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* квота/приватный режим: состояние остаётся в памяти */
    }
  }
  return next;
}

/** Уникальный id пресета (короткий, стабильный, без crypto). */
export function makeWorkspacePresetId(existing: readonly WorkspacePreset[], now: number = Date.now()): string {
  const base = `ws-${now.toString(36)}`;
  const ids = new Set(existing.map((item) => item.id));
  if (!ids.has(base)) return base;
  for (let i = 2; i < 1000; i += 1) {
    const candidate = `${base}-${i}`;
    if (!ids.has(candidate)) return candidate;
  }
  return `${base}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

/**
 * Снимок текущего состояния workspace в пресет: маршруты вкладок каждой
 * панели (в порядке ленты), активная вкладка → индекс, доля сплита.
 * Вкладки «Старт» без подэкрана пропускаются (это не рабочее содержимое).
 */
export function captureWorkspacePreset(state: WorkspaceState, name: string, id: string): WorkspacePreset | null {
  const cleanName = normalizePresetName(name);
  if (!cleanName || !id.trim()) return null;
  const routesFor = (tabIds: readonly string[]): WorkspacePresetPane | null => {
    const routes: WorkspaceRoute[] = [];
    let activeIndex = 0;
    let activeSeen = false;
    const pane = state.panes.p1.tabIds === tabIds ? state.panes.p1 : state.panes.p2;
    for (const tabId of tabIds) {
      const tab = state.tabs[tabId];
      if (!tab) continue;
      if (tab.route.tab === 'start' && !tab.route.subTab) continue;
      const route = normalizePresetRoute(tab.route);
      if (!route) continue;
      if (pane && pane.activeTabId === tabId) {
        activeIndex = routes.length;
        activeSeen = true;
      }
      routes.push(route);
      if (routes.length >= MAX_PRESET_TABS_PER_PANE) break;
    }
    if (routes.length === 0) return null;
    if (!activeSeen) activeIndex = 0;
    return { routes, activeIndex };
  };
  const p1 = routesFor(state.panes.p1.tabIds);
  if (!p1) return null;
  const p2 = state.panes.p2 ? routesFor(state.panes.p2.tabIds) : null;
  return {
    id: id.trim().slice(0, MAX_ID_LEN),
    name: cleanName,
    p1,
    p2,
    ratio: clampRatio(state.splitRatio),
  };
}

export function upsertWorkspacePreset(items: readonly WorkspacePreset[], preset: WorkspacePreset): WorkspacePreset[] {
  const clean = normalizeWorkspacePreset(preset);
  if (!clean) return [...items];
  const rest = items.filter((item) => item.id !== clean.id);
  return [clean, ...rest].slice(0, MAX_WORKSPACE_PRESETS);
}

export function removeWorkspacePreset(items: readonly WorkspacePreset[], id: string): WorkspacePreset[] {
  return items.filter((item) => item.id !== id);
}

export function renameWorkspacePreset(items: readonly WorkspacePreset[], id: string, name: string): WorkspacePreset[] {
  const cleanName = normalizePresetName(name);
  if (!cleanName) return [...items];
  return items.map((item) => (item.id === id ? { ...item, name: cleanName } : item));
}

/** Маршруты пресета → список маршрутов панели (для открытия в workspace). */
export function presetPaneRoutes(preset: WorkspacePreset, pane: 'p1' | 'p2'): WorkspaceRoute[] {
  const src = pane === 'p1' ? preset.p1 : preset.p2;
  return src
    ? src.routes.map((route) => ({ tab: route.tab as (typeof WORKSPACE_SECTIONS)[number], subTab: route.subTab }))
    : [];
}
