/**
 * body-profiles.ts — мультипрофиль замеров тела (BodyTrack, волна 30 / D-17).
 *
 * Профили хранятся в localStorage `he_body_profiles_v1` (JSON-массив, до 5),
 * активный — `he_body_profiles_active_v1` (id строкой). Если хранилища нет,
 * лениво возвращается дефолтный профиль «Я» (id `p_1`) БЕЗ записи в localStorage:
 * первое действие (создание/переименование/переключение/удаление) сохраняет данные.
 *
 * id новых профилей детерминированы — `p_<n>` по максимальному занятому номеру
 * (без Math.random/Date.now). Цвет — id токена темы из `BODY_PROFILE_COLORS`
 * (не hex). Имя: 1–30 символов после trim; пустое/длинное — Error с русским текстом.
 *
 * Замеры не меняют формат и ключи (`he_body_comp`): привязка к профилю —
 * опциональное поле `profileId`. Записи без него считаются замерами первого
 * профиля; `measurementsForProfile` только фильтрует и ничего не пишет.
 */

export const BODY_PROFILES_KEY = 'he_body_profiles_v1';
export const BODY_PROFILES_ACTIVE_KEY = 'he_body_profiles_active_v1';
export const BODY_PROFILES_MAX = 5;
export const BODY_PROFILE_NAME_MAX = 30;
export const DEFAULT_BODY_PROFILE_ID = 'p_1';
export const DEFAULT_BODY_PROFILE_NAME = 'Я';

export const BODY_PROFILE_COLORS = ['accent', 'info', 'ok', 'warn', 'danger'] as const;
export type BodyProfileColor = (typeof BODY_PROFILE_COLORS)[number];

export interface BodyProfile {
  id: string;
  name: string;
  color: BodyProfileColor;
  createdAt: string;
  updatedAt: string;
}

export interface ProfileTaggedMeasurement {
  profileId?: string;
}

function storageGet(key: string): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function nowIso(): string {
  return new Date().toISOString();
}

export function isBodyProfileColor(value: unknown): value is BodyProfileColor {
  return typeof value === 'string' && (BODY_PROFILE_COLORS as readonly string[]).includes(value);
}

function defaultBodyProfile(now: string): BodyProfile {
  return {
    id: DEFAULT_BODY_PROFILE_ID,
    name: DEFAULT_BODY_PROFILE_NAME,
    color: BODY_PROFILE_COLORS[0],
    createdAt: now,
    updatedAt: now,
  };
}

function normalizeStoredProfile(raw: unknown, index: number, fallbackNow: string): BodyProfile | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const id = typeof rec.id === 'string' ? rec.id.trim() : '';
  const rawName = typeof rec.name === 'string' ? rec.name.trim() : '';
  if (!id || !rawName) return null;
  const name = rawName.slice(0, BODY_PROFILE_NAME_MAX);
  const color = isBodyProfileColor(rec.color) ? rec.color : BODY_PROFILE_COLORS[index % BODY_PROFILE_COLORS.length];
  const createdAt = typeof rec.createdAt === 'string' && rec.createdAt.trim() ? rec.createdAt.trim() : fallbackNow;
  const updatedAt = typeof rec.updatedAt === 'string' && rec.updatedAt.trim() ? rec.updatedAt.trim() : createdAt;
  return { id, name, color, createdAt, updatedAt };
}

/** Прочитать профили из хранилища; при отсутствии/мусоре — ленивый дефолт без записи. */
function readProfiles(now: string): BodyProfile[] {
  const raw = storageGet(BODY_PROFILES_KEY);
  if (!raw) return [defaultBodyProfile(now)];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [defaultBodyProfile(now)];
    const seen = new Set<string>();
    const out: BodyProfile[] = [];
    for (let i = 0; i < parsed.length; i += 1) {
      const profile = normalizeStoredProfile(parsed[i], i, now);
      if (!profile || seen.has(profile.id)) continue;
      seen.add(profile.id);
      out.push(profile);
      if (out.length >= BODY_PROFILES_MAX) break;
    }
    return out.length > 0 ? out : [defaultBodyProfile(now)];
  } catch {
    return [defaultBodyProfile(now)];
  }
}

function writeProfiles(profiles: BodyProfile[]): void {
  if (!storageSet(BODY_PROFILES_KEY, JSON.stringify(profiles))) {
    throw new Error('Не удалось сохранить профили: хранилище недоступно');
  }
}

function validateProfileName(name: unknown): string {
  const trimmed = typeof name === 'string' ? name.trim() : '';
  if (!trimmed) throw new Error('Имя профиля не может быть пустым');
  if (trimmed.length > BODY_PROFILE_NAME_MAX) {
    throw new Error(`Имя профиля — не больше ${BODY_PROFILE_NAME_MAX} символов`);
  }
  return trimmed;
}

/** Детерминированный id: следующий свободный `p_<n>` после максимального занятого. */
function nextProfileId(profiles: readonly BodyProfile[]): string {
  const ids = new Set(profiles.map((profile) => profile.id));
  let max = 0;
  for (const profile of profiles) {
    const match = /^p_(\d+)$/.exec(profile.id);
    if (match) max = Math.max(max, Number(match[1]));
  }
  let n = max + 1;
  while (ids.has(`p_${n}`)) n += 1;
  return `p_${n}`;
}

function nextProfileColor(profiles: readonly BodyProfile[]): BodyProfileColor {
  const used = new Set(profiles.map((profile) => profile.color));
  const free = BODY_PROFILE_COLORS.find((color) => !used.has(color));
  return free ?? BODY_PROFILE_COLORS[profiles.length % BODY_PROFILE_COLORS.length];
}

export function listBodyProfiles(): BodyProfile[] {
  return readProfiles(nowIso());
}

export function getActiveBodyProfile(): BodyProfile {
  const profiles = listBodyProfiles();
  const activeId = (storageGet(BODY_PROFILES_ACTIVE_KEY) || '').trim();
  if (activeId) {
    const hit = profiles.find((profile) => profile.id === activeId);
    if (hit) return hit;
  }
  return profiles[0];
}

/**
 * Создать профиль (имя после trim — 1–30 символов, всего не больше 5).
 * Возвращает созданный профиль; активный профиль не меняется.
 */
export function createBodyProfile(name: string): BodyProfile {
  const cleanName = validateProfileName(name);
  const profiles = listBodyProfiles();
  if (profiles.length >= BODY_PROFILES_MAX) {
    throw new Error(`Нельзя добавить больше ${BODY_PROFILES_MAX} профилей`);
  }
  const now = nowIso();
  const profile: BodyProfile = {
    id: nextProfileId(profiles),
    name: cleanName,
    color: nextProfileColor(profiles),
    createdAt: now,
    updatedAt: now,
  };
  writeProfiles([...profiles, profile]);
  return profile;
}

/** Переименовать профиль (1–30 символов после trim). */
export function renameBodyProfile(id: string, name: string): BodyProfile {
  const cleanName = validateProfileName(name);
  const cleanId = typeof id === 'string' ? id.trim() : '';
  const profiles = listBodyProfiles();
  const idx = profiles.findIndex((profile) => profile.id === cleanId);
  if (idx < 0) throw new Error('Профиль не найден');
  const updated: BodyProfile = { ...profiles[idx], name: cleanName, updatedAt: nowIso() };
  writeProfiles(profiles.map((profile, i) => (i === idx ? updated : profile)));
  return updated;
}

/**
 * Удалить профиль. Последний профиль удалить нельзя (возврат текущего списка).
 * При удалении активного активным становится первый оставшийся.
 */
export function deleteBodyProfile(id: string): BodyProfile[] {
  const cleanId = typeof id === 'string' ? id.trim() : '';
  const profiles = listBodyProfiles();
  if (!cleanId || !profiles.some((profile) => profile.id === cleanId)) return profiles;
  if (profiles.length <= 1) return profiles;
  const next = profiles.filter((profile) => profile.id !== cleanId);
  writeProfiles(next);
  const activeId = (storageGet(BODY_PROFILES_ACTIVE_KEY) || '').trim();
  const nextActive = next.some((profile) => profile.id === activeId) ? activeId : next[0].id;
  if (nextActive !== activeId) storageSet(BODY_PROFILES_ACTIVE_KEY, nextActive);
  return next;
}

/** Сделать профиль активным; false — профиль не найден или запись не удалась. */
export function setActiveBodyProfile(id: string): boolean {
  const cleanId = typeof id === 'string' ? id.trim() : '';
  const profiles = listBodyProfiles();
  if (!cleanId || !profiles.some((profile) => profile.id === cleanId)) return false;
  return storageSet(BODY_PROFILES_ACTIVE_KEY, cleanId);
}

/**
 * Замеры выбранного профиля. Записи без `profileId` считаются замерами первого
 * (дефолтного) профиля; чужие профили отфильтровываются. Исходный массив не меняется.
 */
export function measurementsForProfile<T extends ProfileTaggedMeasurement>(
  profileId: string,
  measurements: readonly T[],
): T[] {
  const targetId = typeof profileId === 'string' ? profileId.trim() : '';
  if (!targetId) return [];
  const profiles = listBodyProfiles();
  const legacyOwnerId = profiles[0]?.id ?? DEFAULT_BODY_PROFILE_ID;
  const list = Array.isArray(measurements) ? measurements : [];
  return list.filter((entry) => {
    if (!entry || typeof entry !== 'object') return false;
    const tag = typeof entry.profileId === 'string' ? entry.profileId.trim() : '';
    if (!tag) return targetId === legacyOwnerId;
    return tag === targetId;
  });
}

/** Вернуть копию замера с привязкой к профилю (пустой profileId → активный профиль). */
export function tagMeasurementWithProfile<T extends object>(entry: T, profileId: string): T & { profileId: string } {
  const cleanId = typeof profileId === 'string' ? profileId.trim() : '';
  const id = cleanId || getActiveBodyProfile().id;
  return { ...entry, profileId: id };
}
