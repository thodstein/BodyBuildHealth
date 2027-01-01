/**
 * joints-favorites.ts — JT W11 (SX-16): избранное и «недавние» студии «Суставы».
 *
 * Хранилище: `he_joints_favorites_v1` и `he_joints_recent_v1` (localStorage).
 * Элементы: мышцы, ТТ, области, гайды, исследования, упражнения, режимы движения.
 * Ограничения: избранное ≤ 100, недавние ≤ 30 (новые сверху, дубли вытесняются).
 */
export type JointsEntityKind = 'muscle' | 'trigger_point' | 'area' | 'guide' | 'study' | 'exercise' | 'movement_mode';

export interface JointsFavorite {
  kind: JointsEntityKind;
  id: string;
  label: string;
  addedAt?: string;
}

export const JOINTS_FAVORITES_KEY = 'he_joints_favorites_v1';
export const JOINTS_RECENT_KEY = 'he_joints_recent_v1';
export const JOINTS_FAVORITES_MAX = 100;
export const JOINTS_RECENT_MAX = 30;

const KINDS: JointsEntityKind[] = ['muscle', 'trigger_point', 'area', 'guide', 'study', 'exercise', 'movement_mode'];

function storageGet(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, value);
  } catch {
    /* квота/приватный режим */
  }
}

export function isJointsEntityKind(v: unknown): v is JointsEntityKind {
  return typeof v === 'string' && (KINDS as string[]).includes(v);
}

export function favoriteKey(f: Pick<JointsFavorite, 'kind' | 'id'>): string {
  return `${f.kind}:${f.id}`;
}

function validate(raw: unknown): JointsFavorite | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!isJointsEntityKind(r.kind)) return null;
  const id = typeof r.id === 'string' ? r.id.trim() : '';
  const label = typeof r.label === 'string' ? r.label.trim() : '';
  if (!id || !label) return null;
  const out: JointsFavorite = { kind: r.kind, id, label };
  if (typeof r.addedAt === 'string' && r.addedAt) out.addedAt = r.addedAt;
  return out;
}

function readList(key: string): JointsFavorite[] {
  const raw = storageGet(key);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: JointsFavorite[] = [];
    for (const item of parsed) {
      const v = validate(item);
      if (!v) continue;
      const k = favoriteKey(v);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(v);
    }
    return out;
  } catch {
    return [];
  }
}

export function loadFavorites(): JointsFavorite[] {
  return readList(JOINTS_FAVORITES_KEY);
}

export function isFavorite(kind: JointsEntityKind, id: string): boolean {
  return loadFavorites().some((f) => f.kind === kind && f.id === id);
}

/** Добавить/убрать избранное (toggle). Возвращает новый список. */
export function toggleFavorite(item: JointsFavorite, nowIso?: string): JointsFavorite[] {
  const clean = validate(item);
  if (!clean) return loadFavorites();
  const list = loadFavorites();
  const key = favoriteKey(clean);
  const idx = list.findIndex((f) => favoriteKey(f) === key);
  let next: JointsFavorite[];
  if (idx >= 0) {
    next = list.filter((_, i) => i !== idx);
  } else {
    next = [{ ...clean, addedAt: clean.addedAt || nowIso || new Date().toISOString() }, ...list].slice(
      0,
      JOINTS_FAVORITES_MAX,
    );
  }
  storageSet(JOINTS_FAVORITES_KEY, JSON.stringify(next));
  return next;
}

export function removeFavorite(kind: JointsEntityKind, id: string): JointsFavorite[] {
  const next = loadFavorites().filter((f) => !(f.kind === kind && f.id === id));
  storageSet(JOINTS_FAVORITES_KEY, JSON.stringify(next));
  return next;
}

export function loadRecent(): JointsFavorite[] {
  return readList(JOINTS_RECENT_KEY);
}

/** Отметить просмотр: элемент переходит в начало «недавних» (дубли удаляются). */
export function touchRecent(item: JointsFavorite): JointsFavorite[] {
  const clean = validate(item);
  if (!clean) return loadRecent();
  const key = favoriteKey(clean);
  const next = [clean, ...loadRecent().filter((f) => favoriteKey(f) !== key)].slice(0, JOINTS_RECENT_MAX);
  storageSet(JOINTS_RECENT_KEY, JSON.stringify(next));
  return next;
}

export function clearRecent(): void {
  storageSet(JOINTS_RECENT_KEY, '[]');
}

export function clearFavorites(): void {
  storageSet(JOINTS_FAVORITES_KEY, '[]');
}
