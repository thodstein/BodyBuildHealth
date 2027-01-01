/**
 * modules.ts — X-06 «Модули вкл/выкл» для зоны «Интеллект тренировки».
 *
 * Чистый слой над guarded localStorage: хранит список скрытых модулей
 * (студий и разделов) в `he_modules_v1` как `{ version: 1, disabled: string[] }`.
 * Скрытие — только отображение: данные студий/разделов не удаляются.
 *
 * Id студий — как в реестре `training-studios.ts` (`load`, `exercise`,
 * `joints`, `recovery`). Id разделов — с префиксом студии (`exercise:tempo`,
 * `joints:joints`, `load:strength`, …), иначе id раздела «Упражнение»/«Суставы»
 * совпадает с id студии и скрытие раздела прятало бы студию целиком.
 * Замороженные студии (`diagnostic`, `biomechanics`) скрыть нельзя — их id
 * игнорируются при чтении и записи.
 */

export const MODULES_KEY = 'he_modules_v1';
export const MODULES_EVENT = 'he-modules-updated';

/** Замороженные студии: всегда видны, в disabled не попадают. */
export const FROZEN_MODULE_IDS = ['diagnostic', 'biomechanics'] as const;

/** Студии, которые можно скрыть целиком. */
export const TOGGLEABLE_STUDIO_IDS = ['load', 'exercise', 'joints', 'recovery', 'health'] as const;

/** Ключ модуля-раздела: `studio:section` (например, `exercise:tempo`). */
export function sectionModuleId(studioId: string, sectionId: string): string {
  return `${normalizeId(studioId)}:${normalizeId(sectionId)}`;
}

/** Разделы новых студий (5 + 2 + 1 + 4 + 5 «Здоровье») в виде ключей `studio:section`. */
export const TOGGLEABLE_SECTION_IDS = [
  'load:intelligence',
  'load:strength',
  'load:volume',
  'load:quality',
  'load:periodization',
  'exercise:exercise',
  'exercise:tempo',
  'joints:joints',
  'recovery:metabolic',
  'recovery:protein_kidney',
  'recovery:peri',
  'recovery:mix',
  'health:pulse',
  'health:labs',
  'health:body',
  'health:supps',
  'health:prevention',
] as const;

export type ToggleableStudioId = (typeof TOGGLEABLE_STUDIO_IDS)[number];
export type ToggleableSectionId = (typeof TOGGLEABLE_SECTION_IDS)[number];
export type ModuleId = ToggleableStudioId | ToggleableSectionId;

export interface ModulesState {
  version: 1;
  disabled: string[];
}

const KNOWN_IDS: ReadonlySet<string> = new Set<string>([...TOGGLEABLE_STUDIO_IDS, ...TOGGLEABLE_SECTION_IDS]);

function normalizeId(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim() : '';
}

function isKnownToggleable(id: string): id is ModuleId {
  return KNOWN_IDS.has(id);
}

function isFrozenId(id: string): boolean {
  return (FROZEN_MODULE_IDS as readonly string[]).includes(id);
}

function sanitizeList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    const id = normalizeId(item);
    if (!id || !isKnownToggleable(id) || out.includes(id)) continue;
    out.push(id);
  }
  return out;
}

function readRawState(): { disabled?: unknown } | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(MODULES_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as { disabled?: unknown };
  } catch {
    return null;
  }
}

/** Свежий список скрытых id (неизвестные/пустые/замороженные отбрасываются). */
export function getDisabledModules(): string[] {
  const state = readRawState();
  if (!state) return [];
  return sanitizeList(state.disabled);
}

/** Скрыт ли модуль (id студии или раздела). Замороженные/неизвестные — никогда. */
export function isModuleDisabled(id: string): boolean {
  const key = normalizeId(id);
  if (!key || !isKnownToggleable(key)) return false;
  return getDisabledModules().includes(key);
}

/** Результат записи списка скрытых модулей с честным read-back. */
export interface ModulesWriteResult {
  /** Фактически сохранённый список (перечитан из storage, а не желаемый). */
  list: string[];
  /** true — запись подтверждена чтением из storage (квота/приватный режим не молчат). */
  persisted: boolean;
}

function writeDisabled(list: string[]): ModulesWriteResult {
  const next = sanitizeList(list);
  try {
    if (typeof localStorage === 'undefined') return { list: [], persisted: false };
    const state: ModulesState = { version: 1, disabled: next };
    const payload = JSON.stringify(state);
    localStorage.setItem(MODULES_KEY, payload);
    // Read-back: приватный режим/квота могут молча проигнорировать setItem —
    // тогда возвращаем то, что реально лежит в storage, и persisted=false.
    if (localStorage.getItem(MODULES_KEY) !== payload) {
      return { list: getDisabledModules(), persisted: false };
    }
    const readBack = getDisabledModules();
    const same = readBack.length === next.length && readBack.every((id, i) => id === next[i]);
    return { list: readBack, persisted: same };
  } catch {
    /* приватный режим/квота — навигация продолжает работать без сохранения */
    return { list: getDisabledModules(), persisted: false };
  }
}

function emitModulesChanged(): void {
  try {
    if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
    const ev = typeof CustomEvent === 'function' ? new CustomEvent(MODULES_EVENT) : new Event(MODULES_EVENT);
    window.dispatchEvent(ev);
  } catch {
    /* SSR/test */
  }
}

/**
 * Скрыть/показать модуль с отчётом о сохранении. Неизвестные, пустые и
 * замороженные id игнорируются (список не меняется, persisted=true — состояние
 * совпадает со storage). Событие шлётся только после подтверждённой записи.
 */
export function setModuleDisabledChecked(id: string, disabled: boolean): ModulesWriteResult {
  const key = normalizeId(id);
  const current = getDisabledModules();
  if (!key || !isKnownToggleable(key)) return { list: current, persisted: true };
  const next = disabled ? (current.includes(key) ? current : [...current, key]) : current.filter((x) => x !== key);
  const result = writeDisabled(next);
  if (result.persisted) emitModulesChanged();
  return result;
}

/**
 * Скрыть/показать модуль. Неизвестные, пустые и замороженные id игнорируются
 * (список не меняется). Возвращает актуальный (сохранённый) список скрытых id.
 */
export function setModuleDisabled(id: string, disabled: boolean): string[] {
  return setModuleDisabledChecked(id, disabled).list;
}

/** Обёртка-антоним с отчётом о сохранении: setModuleEnabled('tempo', false) скрывает раздел. */
export function setModuleEnabledChecked(id: string, enabled: boolean): ModulesWriteResult {
  return setModuleDisabledChecked(id, !enabled);
}

/** Обёртка-антоним: setModuleEnabled('tempo', false) скрывает раздел. */
export function setModuleEnabled(id: string, enabled: boolean): string[] {
  return setModuleEnabledChecked(id, enabled).list;
}

/** Вернуть все модули с отчётом о сохранении (read-back: ключ должен исчезнуть). */
export function resetDisabledModulesChecked(): ModulesWriteResult {
  let persisted = false;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(MODULES_KEY);
      persisted = localStorage.getItem(MODULES_KEY) === null;
    }
  } catch {
    /* ignore */
  }
  const list = getDisabledModules();
  if (persisted) emitModulesChanged();
  return { list, persisted };
}

/** Вернуть все модули: очищает ключ и уведомляет подписчиков. */
export function resetDisabledModules(): string[] {
  return resetDisabledModulesChecked().list;
}

/**
 * Подписка на изменения модулей: своё событие, `storage` (другая вкладка,
 * ключ наш или полная очистка) и возврат фокуса на вкладку.
 * Возвращает функцию отписки.
 */
export function subscribeModules(cb: () => void): () => void {
  if (typeof window === 'undefined' || typeof cb !== 'function') return () => {};
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === MODULES_KEY) cb();
  };
  const onCustom = () => cb();
  const onFocus = () => cb();
  window.addEventListener('storage', onStorage);
  window.addEventListener(MODULES_EVENT, onCustom);
  window.addEventListener('focus', onFocus);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(MODULES_EVENT, onCustom);
    window.removeEventListener('focus', onFocus);
  };
}

/** Скрыта ли студия целиком (замороженные — никогда). */
export function isStudioHidden(id: string, disabled: string[] = getDisabledModules()): boolean {
  const key = normalizeId(id);
  if (!key || isFrozenId(key)) return false;
  return disabled.includes(key);
}

/**
 * Скрыт ли раздел (ключ `studio:section`): скрыт сам раздел или скрыта вся
 * его студия по id (кроме замороженных — их скрыть нельзя).
 */
export function isSectionHidden(id: string, disabled: string[] = getDisabledModules()): boolean {
  const key = normalizeId(id);
  if (!key) return false;
  const sep = key.indexOf(':');
  if (sep > 0) {
    const studioId = key.slice(0, sep);
    if (isFrozenId(studioId)) return false;
    if (disabled.includes(studioId)) return true;
  }
  return disabled.includes(key);
}

/**
 * Фильтр реестра студий: убирает скрытые студии и разделы, а студию без
 * единого видимого раздела прячет целиком. Замороженные студии остаются.
 */
export function filterVisibleStudios<T extends { id: string; frozen?: boolean }, S extends { id: string }>(
  entries: Array<{ studio: T; sections: S[] }>,
  disabled: string[] = getDisabledModules(),
): Array<{ studio: T; sections: S[] }> {
  const out: Array<{ studio: T; sections: S[] }> = [];
  for (const { studio, sections } of entries) {
    if (studio.frozen) {
      out.push({ studio, sections });
      continue;
    }
    if (isStudioHidden(studio.id, disabled)) continue;
    const visible = sections.filter((s) => !isSectionHidden(sectionModuleId(studio.id, String(s.id)), disabled));
    if (visible.length === 0) continue;
    out.push({ studio, sections: visible });
  }
  return out;
}
