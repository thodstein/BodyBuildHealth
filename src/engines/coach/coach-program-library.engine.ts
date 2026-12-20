/**
 * coach-program-library.engine.ts — библиотека программ тренера.
 *
 * Хранится в устройственном ключе `he_coach_programs`: он начинается на
 * `he_coach_`, поэтому (а) не переключается вместе с атлетом, (б) синхронизируется
 * между устройствами тренера как обычный ключ. Атлет не видит библиотеку и не
 * может её изменить: в его пространстве этих данных нет.
 *
 * ЧЕСТНЫЕ ГРАНИЦЫ:
 *  • шаблон — это снимок сырых ключей (`CoachProgramBundle`), а не «умная» модель;
 *  • лимиты технические (50 шаблонов, 3 МБ на всю библиотеку) и объясняются в UI;
 *  • парсер терпимый: битый шаблон пропускается, остальные остаются.
 */
import { normalizeProgramBundle, type CoachProgramBundle } from './coach-program-bundle.engine';

/** Данные устройства: библиотека принадлежит тренеру, а не атлету. */
export const COACH_PROGRAMS_KEY = 'he_coach_programs';
export const COACH_PROGRAMS_MAX = 50;
/** Потолок всей библиотеки в localStorage: 3 МБ (технический, не продуктовый). */
export const COACH_PROGRAMS_TOTAL_MAX_CHARS = 3_000_000;
export const PROGRAM_NAME_MAX = 60;
export const PROGRAM_NOTE_MAX = 300;

export interface CoachProgramTemplate {
  id: string;
  name: string;
  note: string;
  createdAt: string;
  updatedAt: string;
  /** Сколько раз программу выдавали — факт для списка, не оценка. */
  issuedCount: number;
  lastIssuedAt: string | null;
  /** С какого атлета сняли (имя на момент сохранения). */
  sourceLabel: string;
  bundle: CoachProgramBundle;
}

export interface CoachProgramsStore {
  version: 1;
  items: CoachProgramTemplate[];
}

export type CoachProgramError = 'name' | 'limit' | 'size' | 'empty' | 'duplicate' | null;

export interface CoachProgramResult {
  store: CoachProgramsStore;
  template: CoachProgramTemplate | null;
  error: CoachProgramError;
}

export function emptyCoachPrograms(): CoachProgramsStore {
  return { version: 1, items: [] };
}

const clean = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';

function nextProgramId(items: CoachProgramTemplate[], now: string): string {
  const base = `p_${now.replace(/[^0-9]/g, '').slice(0, 14)}`;
  let id = base;
  let i = 1;
  while (items.some((t) => t.id === id)) id = `${base}_${++i}`;
  return id;
}

export function parseCoachPrograms(raw: string | null | undefined): CoachProgramsStore {
  if (!raw) return emptyCoachPrograms();
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return emptyCoachPrograms();
    const obj = parsed as Partial<CoachProgramsStore> & Record<string, unknown>;
    if (obj.version !== 1 || !Array.isArray(obj.items)) return emptyCoachPrograms();
    const seen = new Set<string>();
    const seenNames = new Set<string>();
    const items: CoachProgramTemplate[] = [];
    for (const row of obj.items) {
      if (!row || typeof row !== 'object') continue;
      const r = row as unknown as Record<string, unknown>;
      const id = clean(r.id, 80);
      const name = clean(r.name, PROGRAM_NAME_MAX);
      const bundle = normalizeProgramBundle(r.bundle).bundle;
      if (!id || !name || !bundle || seen.has(id) || seenNames.has(name.toLowerCase())) continue;
      seen.add(id);
      seenNames.add(name.toLowerCase());
      items.push({
        id,
        name,
        note: clean(r.note, PROGRAM_NOTE_MAX),
        createdAt: typeof r.createdAt === 'string' ? r.createdAt : '',
        updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : '',
        issuedCount: Number.isFinite(Number(r.issuedCount)) ? Math.max(0, Math.trunc(Number(r.issuedCount))) : 0,
        lastIssuedAt: typeof r.lastIssuedAt === 'string' ? r.lastIssuedAt : null,
        sourceLabel: clean(r.sourceLabel, 60),
        bundle,
      });
      if (items.length >= COACH_PROGRAMS_MAX) break;
    }
    return { version: 1, items };
  } catch {
    return emptyCoachPrograms();
  }
}

export function serializeCoachPrograms(store: CoachProgramsStore): string {
  return JSON.stringify({ version: 1, items: store.items });
}

export function readCoachPrograms(
  storage: { getItem: (k: string) => string | null } | null | undefined,
): CoachProgramsStore {
  if (!storage) return emptyCoachPrograms();
  try {
    return parseCoachPrograms(storage.getItem(COACH_PROGRAMS_KEY));
  } catch {
    return emptyCoachPrograms();
  }
}

/**
 * Запись с честным результатом: `false` — хранилище не приняло данные
 * (квота/приватный режим), проверить запись чтением не удалось или
 * прочитанное значение не совпало. Прежнее значение при этом по возможности
 * восстанавливается; если прочитать его не удалось, ключ снимается, чтобы не
 * оставить частично записанный мусор.
 */
export function writeCoachProgramsChecked(
  storage:
    | {
        getItem?: (k: string) => string | null;
        setItem?: (k: string, v: string) => void;
        removeItem?: (k: string) => void;
      }
    | null
    | undefined,
  store: CoachProgramsStore,
): boolean {
  if (!storage || typeof storage.setItem !== 'function') return false;
  const setItem = storage.setItem.bind(storage);
  const getItem = typeof storage.getItem === 'function' ? storage.getItem.bind(storage) : null;
  const removeItem = typeof storage.removeItem === 'function' ? storage.removeItem.bind(storage) : null;
  const payload = serializeCoachPrograms(store);
  let prev: string | null = null;
  let prevKnown = false;
  if (getItem) {
    try {
      prev = getItem(COACH_PROGRAMS_KEY) ?? null;
      prevKnown = true;
    } catch {
      prevKnown = false;
    }
  }
  const restorePrevious = () => {
    try {
      if (!prevKnown) {
        removeItem?.(COACH_PROGRAMS_KEY);
        return;
      }
      let cur: string | null | undefined;
      try {
        cur = getItem ? (getItem(COACH_PROGRAMS_KEY) ?? null) : undefined;
      } catch {
        cur = undefined;
      }
      if (cur === prev) return;
      if (prev === null) removeItem?.(COACH_PROGRAMS_KEY);
      else setItem(COACH_PROGRAMS_KEY, prev);
    } catch {
      /* восстановление — best-effort: вернуть false всё равно обязаны */
    }
  };
  try {
    setItem(COACH_PROGRAMS_KEY, payload);
  } catch {
    restorePrevious();
    return false;
  }
  if (!getItem) return false;
  let after: string | null;
  try {
    after = getItem(COACH_PROGRAMS_KEY) ?? null;
  } catch {
    restorePrevious();
    return false;
  }
  if (after !== payload) {
    restorePrevious();
    return false;
  }
  return true;
}

export function writeCoachPrograms(
  storage: { setItem: (k: string, v: string) => void } | null | undefined,
  store: CoachProgramsStore,
): void {
  // Совместимая обёртка: старые вызовы не знают про квоту.
  writeCoachProgramsChecked(storage, store);
}

/** Сохранить программу как шаблон. */
export function addCoachProgram(
  store: CoachProgramsStore,
  input: { name: string; note?: string; bundle: unknown; sourceLabel?: string },
  opts: { id?: string; now?: string } = {},
): CoachProgramResult {
  const name = clean(input.name, PROGRAM_NAME_MAX);
  if (!name) return { store, template: null, error: 'name' };
  if (store.items.length >= COACH_PROGRAMS_MAX) return { store, template: null, error: 'limit' };
  if (store.items.some((t) => t.name.toLowerCase() === name.toLowerCase())) {
    return { store, template: null, error: 'duplicate' };
  }
  const bundle = normalizeProgramBundle(input.bundle).bundle;
  if (!bundle) return { store, template: null, error: 'empty' };
  const now = opts.now ?? new Date().toISOString();
  const template: CoachProgramTemplate = {
    id: opts.id ?? nextProgramId(store.items, now),
    name,
    note: clean(input.note, PROGRAM_NOTE_MAX),
    createdAt: now,
    updatedAt: now,
    issuedCount: 0,
    lastIssuedAt: null,
    sourceLabel: clean(input.sourceLabel, 60),
    bundle,
  };
  const next: CoachProgramsStore = { version: 1, items: [...store.items, template] };
  if (serializeCoachPrograms(next).length > COACH_PROGRAMS_TOTAL_MAX_CHARS) {
    return { store, template: null, error: 'size' };
  }
  return { store: next, template, error: null };
}

export function renameCoachProgram(
  store: CoachProgramsStore,
  id: string,
  name: string,
  opts: { now?: string } = {},
): CoachProgramResult {
  const cleanName = clean(name, PROGRAM_NAME_MAX);
  if (!cleanName) return { store, template: null, error: 'name' };
  if (store.items.some((t) => t.id !== id && t.name.toLowerCase() === cleanName.toLowerCase())) {
    return { store, template: null, error: 'duplicate' };
  }
  const idx = store.items.findIndex((t) => t.id === id);
  if (idx < 0) return { store, template: null, error: 'empty' };
  const items = [...store.items];
  const template = { ...items[idx], name: cleanName, updatedAt: opts.now ?? new Date().toISOString() };
  items[idx] = template;
  return { store: { version: 1, items }, template, error: null };
}

export function removeCoachProgram(store: CoachProgramsStore, id: string): CoachProgramsStore {
  const items = store.items.filter((t) => t.id !== id);
  return items.length === store.items.length ? store : { version: 1, items };
}

/** Отметить выдачу (счётчик и дата). Вызывается только после успешной записи. */
export function markCoachProgramIssued(
  store: CoachProgramsStore,
  id: string,
  opts: { now?: string } = {},
): CoachProgramsStore {
  const idx = store.items.findIndex((t) => t.id === id);
  if (idx < 0) return store;
  const now = opts.now ?? new Date().toISOString();
  const items = [...store.items];
  items[idx] = { ...items[idx], issuedCount: items[idx].issuedCount + 1, lastIssuedAt: now, updatedAt: now };
  return { version: 1, items };
}

export function findCoachProgram(store: CoachProgramsStore, id: string): CoachProgramTemplate | null {
  return store.items.find((t) => t.id === id) ?? null;
}

export function coachProgramErrorText(error: CoachProgramError, locale: 'ru' | 'en' = 'ru'): string {
  const en = locale === 'en';
  switch (error) {
    case 'name':
      return en ? 'Program name is required.' : 'Название программы обязательно.';
    case 'limit':
      return en
        ? `Library already has ${COACH_PROGRAMS_MAX} programs — delete one you do not need.`
        : `В библиотеке уже ${COACH_PROGRAMS_MAX} программ — удалите ненужную.`;
    case 'size':
      return en ? 'Program is too large for the library.' : 'Программа слишком большая для библиотеки.';
    case 'duplicate':
      return en
        ? 'A program with this name already exists — choose another name.'
        : 'Программа с таким названием уже есть — назовите иначе.';
    case 'empty':
      return en ? 'The program has no plan.' : 'В программе нет ни одного плана.';
    default:
      return '';
  }
}
