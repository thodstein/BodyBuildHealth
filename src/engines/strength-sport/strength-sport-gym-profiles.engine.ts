/**
 * strength-sport-gym-profiles.engine.ts — профили зала/поездки для конструктора ТА/стронг:
 * именованные наборы доступного оборудования (встроенные пресеты + пользовательские),
 * сохранение/применение и синк-ключ `he_ss_gym_profiles_v1`.
 *
 * Чистые функции: без Date/random, вход не мутируется. Медицинских чисел/норм нет:
 * оборудование — это только значения чипов конструктора (SS_EQUIPMENT_VALUES).
 *
 * Семантика чипов (5 значений UI не меняются):
 *  - 'other' — «Прочее (спецснаряды)»: йок/камни/лог/сани/покрышка/гиря/диски/резинки и т.п.;
 *    в пуле и builder это единый признак «спецснаряды доступны» (`hasSpecialtyEquipment`).
 *  - legacy-алиасы (`specialty`, `sled`, `kettlebell`, `plate`, `band`, `suspension`, `smith`,
 *    `rope`, `strongman`, а также `db`/`dumbbells` → `dumbbell`) при сохранении/чтении/сравнении
 *    профиля приводятся к канону из SS_EQUIPMENT_VALUES — данные не теряются молча.
 *  - `bodyweight` — не чип-снаряд (вес тела доступен всегда), в профиль не сохраняется.
 *  - сравнение наборов точное: `['barbell']` ≠ `['barbell','specialty']` (последний = `['barbell','other']`).
 */

export const SS_GYM_PROFILES_KEY = 'he_ss_gym_profiles_v1';
/** Лимит пользовательских профилей (встроенные всегда доступны отдельно). */
export const SS_GYM_PROFILES_MAX = 20;
/** Лимит длины названия профиля (как maxLength поля ввода). */
export const SS_GYM_PROFILE_NAME_MAX = 40;

/** Фактические значения чипов оборудования в конструкторе ТА/стронг. */
export const SS_EQUIPMENT_VALUES: readonly string[] = ['barbell', 'dumbbell', 'machine', 'cable', 'other'];

/**
 * Legacy-алиасы оборудования → канонический чип из SS_EQUIPMENT_VALUES.
 * Спецснаряды (как в SS_SPECIALTY_EQUIPMENT пула) сведены к 'other';
 * иначе старый профиль с 'specialty'/'sled'/'kettlebell' терял бы спецснаряды
 * и ложно совпадал с набором без них.
 */
const LEGACY_EQUIPMENT_ALIASES: Readonly<Record<string, string>> = {
  specialty: 'other',
  strongman: 'other',
  sled: 'other',
  kettlebell: 'other',
  plate: 'other',
  band: 'other',
  suspension: 'other',
  smith: 'other',
  rope: 'other',
  db: 'dumbbell',
  dumbbells: 'dumbbell',
};

export interface SSGymProfile {
  id: string;
  name: string;
  equipment: string[];
  builtin?: boolean;
}

/** Встроенные пресеты: всегда в списке, не редактируются и не удаляются. */
export const BUILTIN_GYM_PROFILES: readonly SSGymProfile[] = [
  {
    id: 'builtin_full_gym',
    name: 'Полный зал',
    equipment: [...SS_EQUIPMENT_VALUES],
    builtin: true,
  },
  {
    id: 'builtin_barbell_only',
    name: 'Только штанга',
    equipment: ['barbell'],
    builtin: true,
  },
  {
    id: 'builtin_travel_min',
    name: 'В поездке / минимум',
    // Честный минимум без спецснарядов: йок/камни/лог/сани заменяются фолбэком.
    equipment: ['dumbbell'],
    builtin: true,
  },
];

const BUILTIN_IDS: ReadonlySet<string> = new Set(BUILTIN_GYM_PROFILES.map((p) => p.id));
const BUILTIN_NAME_KEYS: ReadonlySet<string> = new Set(BUILTIN_GYM_PROFILES.map((p) => p.name.toLowerCase()));

function nameKey(name: string): string {
  return name.toLowerCase();
}

/** Trim/схлопывание пробелов/контрольных символов и ограничение длины. Пустое → ''. */
export function sanitizeGymProfileName(name: unknown): string {
  if (typeof name !== 'string') return '';
  return name
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, SS_GYM_PROFILE_NAME_MAX)
    .trim();
}

/**
 * Нормализация списка оборудования: значения чипов + legacy-алиасы → канон
 * (см. LEGACY_EQUIPMENT_ALIASES), дедуп, стабильный порядок (как SS_EQUIPMENT_VALUES).
 * Неизвестные токены и 'bodyweight' (не чип) отбрасываются.
 */
export function normalizeGymEquipment(eq: unknown): string[] {
  if (!Array.isArray(eq)) return [];
  const present = new Set<string>();
  for (const raw of eq) {
    if (typeof raw !== 'string') continue;
    const v = raw.trim().toLowerCase();
    if (!v) continue;
    const canon = LEGACY_EQUIPMENT_ALIASES[v] ?? v;
    if (SS_EQUIPMENT_VALUES.includes(canon)) present.add(canon);
  }
  return SS_EQUIPMENT_VALUES.filter((v) => present.has(v));
}

/**
 * Волна 21 (B-2): нормализация оборудования, восстановленного из внешних
 * источников (снапшот плана, профиль, boot-персист хука/черновик): legacy-алиасы
 * (specialty/sled/kettlebell/…) → канонический чип 'other', db/dumbbells → dumbbell.
 * Если после нормализации ничего не осталось ('bodyweight'/неизвестные токены),
 * оставляем исходный список строк: пустой набор в UI значит «всё доступно», и
 * подмена ограниченного легаси-набора на пустой молча расширила бы доступ.
 * Не-массив → []. Не мутирует вход.
 */
export function normalizeRestoredEquipment(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string').slice(0, 40) : null;
  if (!list) return [];
  const normalized = normalizeGymEquipment(list);
  return normalized.length ? normalized : list;
}

/** Детерминированный хеш имени (FNV-1a 32-bit, base36) — без Date/random. */
function nameHash(name: string): string {
  const s = nameKey(name);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

/** Детерминированный id: `gp_<hash(name)>_<n>` с учётом занятых/builtin id. */
function nextGymProfileId(name: string, taken: ReadonlySet<string>): string {
  const base = nameHash(name);
  for (let n = 1; n <= 10000; n++) {
    const id = `gp_${base}_${n}`;
    if (!taken.has(id) && !BUILTIN_IDS.has(id)) return id;
  }
  let n = 10001;
  let id = `gp_${base}_${n}`;
  while (taken.has(id) || BUILTIN_IDS.has(id)) {
    n++;
    id = `gp_${base}_${n}`;
  }
  return id;
}

/**
 * Нормализовать список пользовательских профилей из сырых данных:
 * только валидные (непустое имя/оборудование), без builtin-записей и дублей id/имени,
 * лимит `max`; id генерируется детерминированно, если отсутствует/невалиден.
 * Возвращает новые объекты/массивы (вход не мутируется).
 */
function normalizeUserProfiles(raw: unknown, max = SS_GYM_PROFILES_MAX): SSGymProfile[] {
  if (!Array.isArray(raw) || max <= 0) return [];
  const out: SSGymProfile[] = [];
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  for (const item of raw) {
    if (out.length >= max) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const p = item as Record<string, unknown>;
    if (p.builtin === true) continue;
    const name = sanitizeGymProfileName(p.name);
    if (!name) continue;
    const equipment = normalizeGymEquipment(p.equipment);
    if (!equipment.length) continue;
    const key = nameKey(name);
    if (BUILTIN_NAME_KEYS.has(key) || seenNames.has(key)) continue;
    let id = typeof p.id === 'string' ? p.id.trim() : '';
    // builtin id зарезервированы; дубль id — берём только первую запись.
    if (id && (BUILTIN_IDS.has(id) || seenIds.has(id))) continue;
    if (!id) id = nextGymProfileId(name, seenIds);
    seenIds.add(id);
    seenNames.add(key);
    out.push({ id, name, equipment });
  }
  return out;
}

/** Нормализованный набор оборудования профиля (копия, безопасно для null/undefined). */
export function equipmentForGymProfile(profile: { equipment?: unknown } | null | undefined): string[] {
  return normalizeGymEquipment(profile?.equipment);
}

/**
 * Совпадает ли профиль с текущим набором оборудования: точное равенство
 * канонических наборов (legacy-алиасы сведены к канону, поэтому
 * `['barbell']` не матчит `['barbell','specialty']` = `['barbell','other']`).
 */
export function gymProfileMatchesEquipment(
  profile: { equipment?: unknown } | null | undefined,
  equipment: unknown,
): boolean {
  const a = equipmentForGymProfile(profile);
  const b = normalizeGymEquipment(equipment);
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/** Встроенные пресеты + пользовательские профили (новые объекты/массивы). */
export function gymProfilesForDisplay(userProfiles: unknown = []): SSGymProfile[] {
  const builtins: SSGymProfile[] = BUILTIN_GYM_PROFILES.map((p) => ({
    id: p.id,
    name: p.name,
    equipment: [...p.equipment],
    builtin: true,
  }));
  return [...builtins, ...normalizeUserProfiles(userProfiles, SS_GYM_PROFILES_MAX)];
}

export interface SSGymProfileInput {
  id?: string;
  name: string;
  equipment: string[];
}

export interface SSGymProfileUpsertResult {
  ok: boolean;
  profiles: SSGymProfile[];
  profile?: SSGymProfile;
  error?: string;
}

/**
 * Создать или обновить пользовательский профиль зала.
 * `existing` — дополнительные существующие профили (напр., прочитанные из хранилища):
 * учитываются при проверке дублей и входят в результат.
 * Встроенные профили защищены: их id/имена зарезервированы (обновить/занять нельзя).
 */
export function upsertGymProfile(
  profiles: readonly SSGymProfile[],
  input: SSGymProfileInput,
  existing: readonly SSGymProfile[] = [],
): SSGymProfileUpsertResult {
  const rawCurrent = [...(Array.isArray(profiles) ? profiles : []), ...(Array.isArray(existing) ? existing : [])];
  const current = normalizeUserProfiles(rawCurrent, SS_GYM_PROFILES_MAX);

  const targetId = input && typeof input.id === 'string' ? input.id.trim() : '';
  if (targetId && BUILTIN_IDS.has(targetId)) {
    return { ok: false, profiles: current, error: 'Встроенный профиль изменить нельзя' };
  }

  const name = sanitizeGymProfileName(input?.name);
  if (!name) return { ok: false, profiles: current, error: 'Укажите название профиля' };

  const equipment = normalizeGymEquipment(input?.equipment);
  if (!equipment.length) {
    return { ok: false, profiles: current, error: 'Выберите хотя бы один снаряд' };
  }

  const key = nameKey(name);
  if (BUILTIN_NAME_KEYS.has(key)) {
    return { ok: false, profiles: current, error: `Имя «${name}» занято встроенным профилем` };
  }
  if (current.some((p) => p.id !== targetId && nameKey(p.name) === key)) {
    return { ok: false, profiles: current, error: `Профиль с именем «${name}» уже есть` };
  }

  const idx = targetId ? current.findIndex((p) => p.id === targetId) : -1;
  if (idx >= 0) {
    const prev = current[idx];
    const updated: SSGymProfile = { id: prev.id, name, equipment };
    const next = current.map((p, i) => (i === idx ? updated : p));
    return {
      ok: true,
      profiles: next,
      profile: { id: updated.id, name: updated.name, equipment: [...updated.equipment] },
    };
  }

  if (current.length >= SS_GYM_PROFILES_MAX) {
    return { ok: false, profiles: current, error: `Достигнут лимит профилей (${SS_GYM_PROFILES_MAX})` };
  }

  const taken = new Set<string>();
  for (const p of current) taken.add(p.id);
  const id = nextGymProfileId(name, taken);
  const created: SSGymProfile = { id, name, equipment };
  return {
    ok: true,
    profiles: [...current, created],
    profile: { id: created.id, name: created.name, equipment: [...created.equipment] },
  };
}

export interface SSGymProfileDeleteResult {
  ok: boolean;
  profiles: SSGymProfile[];
  error?: string;
}

/** Удалить пользовательский профиль; встроенные профили защищены. */
export function deleteGymProfile(profiles: readonly SSGymProfile[], id: string): SSGymProfileDeleteResult {
  const current = normalizeUserProfiles(profiles, SS_GYM_PROFILES_MAX);
  const target = typeof id === 'string' ? id.trim() : '';
  if (target && BUILTIN_IDS.has(target)) {
    return { ok: false, profiles: current, error: 'Встроенный профиль удалить нельзя' };
  }
  if (!target) return { ok: false, profiles: current, error: 'Профиль не найден' };
  if (!current.some((p) => p.id === target)) {
    return { ok: false, profiles: current, error: 'Профиль не найден' };
  }
  return { ok: true, profiles: current.filter((p) => p.id !== target) };
}

function resolveStorage(storage?: Storage | null): Storage | null {
  if (storage !== undefined) return storage;
  try {
    if (typeof localStorage !== 'undefined' && localStorage) return localStorage;
  } catch {
    /* доступ к localStorage запрещён (приватный режим/iframe) */
  }
  return null;
}

/**
 * Прочитать пользовательские профили из хранилища (builtin всегда из константы).
 * Битый JSON/чужие типы/недоступное хранилище → [] без throw.
 */
export function loadGymProfiles(storage?: Storage): SSGymProfile[] {
  const st = resolveStorage(storage);
  if (!st) return [];
  try {
    const raw = st.getItem(SS_GYM_PROFILES_KEY);
    if (!raw) return [];
    return normalizeUserProfiles(JSON.parse(raw), SS_GYM_PROFILES_MAX);
  } catch (e) {
    try {
      console.warn('[SS gym profiles] профили не прочитаны (битые данные?):', e);
    } catch {
      /* noop */
    }
    return [];
  }
}

/**
 * Сохранить пользовательские профили (без builtin, с лимитом/валидацией).
 * Честный boolean: quota/недоступное хранилище → false.
 */
export function saveGymProfiles(profiles: readonly SSGymProfile[], storage?: Storage): boolean {
  const st = resolveStorage(storage);
  if (!st) return false;
  try {
    if (!Array.isArray(profiles)) return false;
    const clean = normalizeUserProfiles(profiles, SS_GYM_PROFILES_MAX);
    st.setItem(SS_GYM_PROFILES_KEY, JSON.stringify(clean));
    return true;
  } catch (e) {
    try {
      console.warn('[SS gym profiles] профили НЕ сохранены (квота/хранилище недоступно):', e);
    } catch {
      /* noop */
    }
    return false;
  }
}
