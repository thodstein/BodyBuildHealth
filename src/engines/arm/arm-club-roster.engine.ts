/**
 * arm-club-roster.engine.ts — P2-2: локальный ростер клуба и роли как метки состава.
 *
 * Честные границы (см. ARM_CLUB_ROSTER_DISCLAIMER_RU / docs/ARM-SERVER-ROLES-RLS-PLAN):
 * это НЕ контроль доступа — только локальные метки состава клуба (owner/coach/athlete/viewer)
 * для экспорта и учёта. Серверные таблицы, RLS-политики и RPC не развёрнуты (нет доступа
 * к Supabase) — внешний блокер. Любой, у кого есть доступ к устройству или бэкапу, видит данные.
 *
 * Модуль чистый и детерминированный: без сети, системных часов и случайности (nowIso
 * передаётся аргументом). Storage-слой (load/save/clear) тонкий и не бросает ошибки наружу.
 * Ростер не является health-ключом (в ARM_HEALTH_STORAGE_KEYS не входит и consent-гейтом
 * не закрывается).
 */

export type ArmClubRole = 'owner' | 'coach' | 'athlete' | 'viewer';

export interface ArmClubMember {
  id: string;
  name: string;
  role: ArmClubRole;
  athleteId?: string;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ArmClubRoster {
  version: 1;
  clubName: string;
  members: ArmClubMember[];
}

export interface ArmClubMemberInput {
  name: string;
  role?: ArmClubRole;
  athleteId?: string;
  note?: string;
}

export type ArmClubErrorCode = 'name_empty' | 'members_cap' | 'invalid_role' | 'not_found';

export interface ArmClubMutationResult {
  roster: ArmClubRoster;
  member?: ArmClubMember;
  code?: ArmClubErrorCode;
}

export type ArmClubImportErrorCode = 'empty' | 'json' | 'format' | 'version';

export const ARM_CLUB_ROSTER_KEY = 'he_arm_club_roster_v1';
export const ARM_CLUB_MEMBERS_CAP = 100;
export const ARM_CLUB_ROLE_ORDER: readonly ArmClubRole[] = ['owner', 'coach', 'athlete', 'viewer'];

export const ARM_CLUB_ROLE_RU: Record<ArmClubRole, string> = {
  owner: 'владелец',
  coach: 'тренер',
  athlete: 'атлет',
  viewer: 'наблюдатель',
};

export const ARM_CLUB_ROLE_EN: Record<ArmClubRole, string> = {
  owner: 'owner',
  coach: 'coach',
  athlete: 'athlete',
  viewer: 'viewer',
};

export const ARM_CLUB_ROSTER_DISCLAIMER_RU =
  'Ростер и роли — локальные метки состава для экспорта/учёта; это НЕ контроль доступа. ' +
  'Серверные таблицы/RLS/RPC не развёрнуты (нет доступа к Supabase), см. docs/ARM-SERVER-ROLES-RLS-PLAN — внешний блокер. ' +
  'Любой с доступом к устройству/бэкапу видит данные.';

export const ARM_CLUB_ROSTER_DISCLAIMER_EN =
  'Roster and roles are local labels for export and record-keeping only; this is NOT access control. ' +
  'Server tables/RLS/RPC are not deployed (no Supabase access), see docs/ARM-SERVER-ROLES-RLS-PLAN — external blocker. ' +
  'Anyone with access to the device or backup can see the data.';

/* ── Внутренние константы и утилиты ────────────────────────────────────────── */

const MAX_CLUB_NAME = 80;
const MAX_NAME = 80;
const MAX_ID = 80;
const MAX_ATHLETE_ID = 80;
const MAX_NOTE = 300;
const MAX_TIMESTAMP = 40;
const MAX_IMPORT_CHARS = 512 * 1024;
const DANGEROUS_KEYS = new Set<string>(['__proto__', 'constructor', 'prototype']);
const ROLE_SET = new Set<string>(ARM_CLUB_ROLE_ORDER);

/** Строковое поле: trim + ограничение длины; не-строка трактуется как пустая (без исключений). */
function clipStr(value: unknown, cap: number): string {
  return typeof value === 'string' ? value.trim().slice(0, cap) : '';
}

function isRole(value: unknown): value is ArmClubRole {
  return typeof value === 'string' && ROLE_SET.has(value);
}

/** Slug из имени: только латиница/цифры; пустой результат → `member`. */
function slugFromName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  return slug || 'member';
}

/** Детерминированный уникальный id ≤80: при коллизии суффиксы `_2`, `_3`, … */
function uniqueMemberId(base: string, taken: ReadonlySet<string>): string {
  const root = base.slice(0, MAX_ID);
  if (!taken.has(root)) return root;
  let n = 2;
  for (;;) {
    const suffix = `_${n}`;
    const candidate = `${root.slice(0, MAX_ID - suffix.length)}${suffix}`;
    if (!taken.has(candidate)) return candidate;
    n += 1;
  }
}

function resolveStore(store?: Storage | null): Storage | null {
  if (store) return store;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/* ── Нормализация и базовые операции ───────────────────────────────────────── */

export function emptyArmClubRoster(): ArmClubRoster {
  return { version: 1, clubName: '', members: [] };
}

/**
 * Безопасная нормализация (prototype-safe, без исключений):
 * - только объект; `version` всегда приводится к 1;
 * - `clubName` — trimmed ≤80; `members` — только массив;
 * - запись: id (строка ≤80, иначе детерминированный `mem_<slug(name)>_<index>`; небезопасные
 *   `__proto__`/`constructor`/`prototype` тоже заменяются slug-ом), name trimmed ≤80 (пустые
 *   отбрасываются), role только из ARM_CLUB_ROLE_ORDER (иначе `athlete`), athleteId ≤80
 *   (пустое → undefined), note ≤300 (пустое → undefined), createdAt/updatedAt ≤40 (пустые → '');
 * - дубль id: детерминированно остаётся ПЕРВАЯ запись (порядок массива);
 * - список ограничен ARM_CLUB_MEMBERS_CAP (первые по порядку).
 */
export function normalizeArmClubRoster(raw: unknown): ArmClubRoster {
  try {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return emptyArmClubRoster();
    const src = raw as Record<string, unknown>;
    const clubName = clipStr(src.clubName, MAX_CLUB_NAME);
    const list = Array.isArray(src.members) ? src.members : [];
    const members: ArmClubMember[] = [];
    const seen = new Set<string>();
    for (let index = 0; index < list.length; index += 1) {
      const item = list[index];
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const m = item as Record<string, unknown>;
      const name = clipStr(m.name, MAX_NAME);
      if (!name) continue;
      const rawId = clipStr(m.id, MAX_ID);
      const id = rawId && !DANGEROUS_KEYS.has(rawId) ? rawId : `mem_${slugFromName(name)}_${index}`.slice(0, MAX_ID);
      // Дубль id: первая запись побеждает (детерминированно, без учёта времени).
      if (seen.has(id)) continue;
      seen.add(id);
      const role: ArmClubRole = isRole(m.role) ? m.role : 'athlete';
      const athleteId = clipStr(m.athleteId, MAX_ATHLETE_ID);
      const note = clipStr(m.note, MAX_NOTE);
      const createdAt = clipStr(m.createdAt, MAX_TIMESTAMP);
      const updatedAt = clipStr(m.updatedAt, MAX_TIMESTAMP);
      members.push({
        id,
        name,
        role,
        ...(athleteId ? { athleteId } : {}),
        ...(note ? { note } : {}),
        createdAt,
        updatedAt,
      });
      if (members.length >= ARM_CLUB_MEMBERS_CAP) break;
    }
    return { version: 1, clubName, members };
  } catch {
    return emptyArmClubRoster();
  }
}

/**
 * Добавление участника (чистая функция, входной ростер не мутируется).
 * Ошибки: `name_empty` (имя пустое), `members_cap` (лимит 100), `invalid_role`
 * (явно переданная роль вне owner/coach/athlete/viewer; без роли — `athlete`).
 * id: `mem_<slug(name)>` + суффикс `_2`, `_3`, … при коллизии; createdAt=updatedAt=nowIso.
 */
export function addArmClubMember(
  roster: ArmClubRoster | null | undefined,
  input: ArmClubMemberInput,
  nowIso = '',
): ArmClubMutationResult {
  const base = normalizeArmClubRoster(roster);
  const name = clipStr(input?.name, MAX_NAME);
  if (!name) return { roster: base, code: 'name_empty' };
  if (base.members.length >= ARM_CLUB_MEMBERS_CAP) return { roster: base, code: 'members_cap' };
  const requestedRole = input?.role;
  if (requestedRole !== undefined && !isRole(requestedRole)) return { roster: base, code: 'invalid_role' };
  const role: ArmClubRole = requestedRole === undefined ? 'athlete' : requestedRole;
  const taken = new Set(base.members.map((m) => m.id));
  const id = uniqueMemberId(`mem_${slugFromName(name)}`, taken);
  const now = clipStr(nowIso, MAX_TIMESTAMP);
  const athleteId = clipStr(input?.athleteId, MAX_ATHLETE_ID);
  const note = clipStr(input?.note, MAX_NOTE);
  const member: ArmClubMember = {
    id,
    name,
    role,
    ...(athleteId ? { athleteId } : {}),
    ...(note ? { note } : {}),
    createdAt: now,
    updatedAt: now,
  };
  return { roster: { ...base, members: [...base.members, member] }, member };
}

/**
 * Обновление участника по id (чистая функция, входной ростер не мутируется).
 * `note: null` / `athleteId: null` очищают поле; пустое имя → `name_empty`;
 * невалидная роль → `invalid_role`; неизвестный id → `not_found`; updatedAt = nowIso.
 */
export function updateArmClubMember(
  roster: ArmClubRoster | null | undefined,
  id: string,
  patch: { name?: string; role?: ArmClubRole; note?: string | null; athleteId?: string | null },
  nowIso = '',
): ArmClubMutationResult {
  const base = normalizeArmClubRoster(roster);
  const targetId = clipStr(id, MAX_ID);
  const index = base.members.findIndex((m) => m.id === targetId);
  if (index < 0) return { roster: base, code: 'not_found' };
  const member = base.members[index];
  const p = patch && typeof patch === 'object' ? patch : {};
  let nextName = member.name;
  if (p.name !== undefined) {
    const name = clipStr(p.name, MAX_NAME);
    if (!name) return { roster: base, code: 'name_empty' };
    nextName = name;
  }
  let nextRole = member.role;
  if (p.role !== undefined) {
    if (!isRole(p.role)) return { roster: base, code: 'invalid_role' };
    nextRole = p.role;
  }
  const nextNote =
    p.note === undefined ? member.note : p.note === null ? undefined : clipStr(p.note, MAX_NOTE) || undefined;
  const nextAthleteId =
    p.athleteId === undefined
      ? member.athleteId
      : p.athleteId === null
        ? undefined
        : clipStr(p.athleteId, MAX_ATHLETE_ID) || undefined;
  const next: ArmClubMember = {
    id: member.id,
    name: nextName,
    role: nextRole,
    ...(nextAthleteId ? { athleteId: nextAthleteId } : {}),
    ...(nextNote ? { note: nextNote } : {}),
    createdAt: member.createdAt,
    updatedAt: clipStr(nowIso, MAX_TIMESTAMP),
  };
  const members = base.members.slice();
  members[index] = next;
  return { roster: { ...base, members }, member: next };
}

/** Удаление по id (чистая функция): отсутствующий id → нормализованный ростер без изменений. */
export function removeArmClubMember(roster: ArmClubRoster | null | undefined, id: string): ArmClubRoster {
  const base = normalizeArmClubRoster(roster);
  const targetId = clipStr(id, MAX_ID);
  return { ...base, members: base.members.filter((m) => m.id !== targetId) };
}

/** Название клуба: trimmed ≤80 (чистая функция). */
export function setArmClubName(roster: ArmClubRoster | null | undefined, clubName: string): ArmClubRoster {
  const base = normalizeArmClubRoster(roster);
  return { ...base, clubName: clipStr(clubName, MAX_CLUB_NAME) };
}

/** Счётчик участников по каждой роли — все 4 ключа всегда присутствуют (нули включительно). */
export function armClubRoleCounts(roster: ArmClubRoster | null | undefined): Record<ArmClubRole, number> {
  const counts: Record<ArmClubRole, number> = { owner: 0, coach: 0, athlete: 0, viewer: 0 };
  for (const m of normalizeArmClubRoster(roster).members) counts[m.role] += 1;
  return counts;
}

/* ── Экспорт / импорт JSON ─────────────────────────────────────────────────── */

/**
 * JSON-экспорт состава (детерминированный): без `exportedAt`, часов и случайности,
 * поэтому одинаковый ростер всегда даёт одинаковую строку.
 */
export function exportArmClubRosterJson(roster: ArmClubRoster | null | undefined): string {
  const clean = normalizeArmClubRoster(roster);
  return JSON.stringify(
    { format: 'arm-club-roster', version: 1, clubName: clean.clubName, members: clean.members },
    null,
    2,
  );
}

/**
 * Импорт JSON-экспорта состава:
 * пустая строка/whitespace → `empty`; невалидный JSON → `json`;
 * не объект / чужой format / строка длиннее 512 КБ → `format`; version !== 1 → `version`.
 */
export function importArmClubRosterJson(raw: string): {
  ok: boolean;
  roster?: ArmClubRoster;
  code?: ArmClubImportErrorCode;
} {
  if (typeof raw !== 'string') return { ok: false, code: 'empty' };
  if (raw.length > MAX_IMPORT_CHARS) return { ok: false, code: 'format' };
  if (!raw.trim()) return { ok: false, code: 'empty' };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, code: 'json' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ok: false, code: 'format' };
  const obj = parsed as Record<string, unknown>;
  if (obj.format !== 'arm-club-roster') return { ok: false, code: 'format' };
  if (obj.version !== 1) return { ok: false, code: 'version' };
  return { ok: true, roster: normalizeArmClubRoster(obj) };
}

/**
 * Слияние ростеров: union по id, существующие локальные записи НЕ перетираются
 * (как mergeArmCoachWorkspaces), новые из incoming добавляются нормализованными,
 * лимит ARM_CLUB_MEMBERS_CAP. clubName — локальное, если пустое — берём incoming.
 */
export function mergeArmClubRosters(
  local: ArmClubRoster | null | undefined,
  incoming: ArmClubRoster | null | undefined,
): ArmClubRoster {
  const a = normalizeArmClubRoster(local);
  const b = normalizeArmClubRoster(incoming);
  const members = a.members.slice();
  const seen = new Set(members.map((m) => m.id));
  for (const m of b.members) {
    if (members.length >= ARM_CLUB_MEMBERS_CAP) break;
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    members.push(m);
  }
  return normalizeArmClubRoster({ version: 1, clubName: a.clubName || b.clubName, members });
}

/* ── Экспорт CSV ───────────────────────────────────────────────────────────── */

function csvCell(value: string): string {
  let text = value;
  // Защита от CSV-инъекций: ведущие =, +, -, @, tab, CR — префикс апострофом.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  // RFC-4180-подобное экранирование: кавычки внутри поля удваиваются.
  if (/[",\r\n\t]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

/**
 * CSV состава: заголовок `name,role,athleteId,note,updatedAt`, строки через CRLF,
 * в конце тоже CRLF (детерминированно). Защита от формул Excel/Sheets: значения,
 * начинающиеся с `=`, `+`, `-`, `@`, tab, CR, получают префикс `'`.
 */
export function buildArmClubRosterCsv(roster: ArmClubRoster | null | undefined): string {
  const clean = normalizeArmClubRoster(roster);
  const rows = clean.members.map((m) =>
    [m.name, m.role, m.athleteId ?? '', m.note ?? '', m.updatedAt].map(csvCell).join(','),
  );
  const lines = ['name,role,athleteId,note,updatedAt', ...rows];
  return `${lines.join('\r\n')}\r\n`;
}

/* ── Storage-слой ──────────────────────────────────────────────────────────── */

export function loadArmClubRoster(store?: Storage | null): ArmClubRoster {
  try {
    const s = resolveStore(store);
    if (!s) return emptyArmClubRoster();
    const raw = s.getItem(ARM_CLUB_ROSTER_KEY);
    return normalizeArmClubRoster(raw ? JSON.parse(raw) : null);
  } catch {
    return emptyArmClubRoster();
  }
}

export function saveArmClubRoster(
  roster: ArmClubRoster,
  store?: Storage | null,
): { ok: boolean; roster?: ArmClubRoster; error?: string } {
  try {
    const s = resolveStore(store);
    if (!s) return { ok: false, error: 'Storage недоступен.' };
    const clean = normalizeArmClubRoster(roster);
    s.setItem(ARM_CLUB_ROSTER_KEY, JSON.stringify(clean));
    return { ok: true, roster: clean };
  } catch (e: any) {
    return { ok: false, error: String(e?.message || e) };
  }
}

export function clearArmClubRoster(store?: Storage | null): void {
  try {
    resolveStore(store)?.removeItem(ARM_CLUB_ROSTER_KEY);
  } catch {
    /* ignore */
  }
}
