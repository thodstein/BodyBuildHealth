/**
 * exercise-media-packs.engine.ts — D-22: чистый движок опциональных внешних медиа-паков упражнений.
 *
 * Каталог (src/data/exercise-media-packs.ts) хранит только метаданные доноров; ни один пак
 * не подключён (status: 'metadata-only'). Движок отвечает на вопросы:
 *  - проходит ли пак в бюджет APK/PWA (§8.7 MASTER-PLAN: выборочно 2–4 МБ; тяжёлое — Windows/desktop);
 *  - куда он будет положен при явной загрузке (public/exercise-media/<id>);
 *  - можно ли его медиа реально грузить (по умолчанию — нет; только явный opt-in + правила платформы);
 *  - валиден ли index.json пака (строгая проверка путей/расширений/уникальности id/лимита 20 000);
 *  - строка атрибуции (донор + лицензия + ссылка).
 *
 * Внешних запросов и чтения диска здесь нет: модуль детерминированный и пригоден для UI/тестов.
 */
import { EXERCISE_MEDIA_PACKS } from '../../data/exercise-media-packs';
import type { ExerciseMediaPack, ExerciseMediaPackPolicy } from '../../data/exercise-media-packs';

export { EXERCISE_MEDIA_PACKS };
export type { ExerciseMediaPack, ExerciseMediaPackPolicy };

/**
 * Лимит APK/PWA-бюджета по §8.7 MASTER-PLAN-2026-12-30: выборочно 2–4 МБ данных движений;
 * всё тяжёлое — Windows-версия (desktop) или внешний опциональный пак.
 */
export const PACK_BUDGET_LIMITS = { apkMaxMb: 4 } as const;

export interface PackBudgetOptions {
  /** Переопределение лимита, МБ (по умолчанию PACK_BUDGET_LIMITS.apkMaxMb); невалидное значение → дефолт. */
  limitMb?: number;
}

export interface PackBudgetReport {
  allowed: boolean;
  reason: string;
  estimatedMb: number;
}

export type ExerciseMediaPackPlatform = 'web' | 'apk' | 'desktop';

export interface PackLoadOptions {
  /** Явное согласие пользователя на загрузку внешнего пака; по умолчанию false. */
  userOptIn?: boolean;
  /** Платформа; по умолчанию 'web'. */
  platform?: ExerciseMediaPackPlatform;
}

export type ExerciseMediaPackIndexKind = 'gif' | 'png' | 'jpg' | 'webp' | 'glb' | 'json';

export interface ExerciseMediaPackIndexItem {
  id: string;
  name: string;
  file: string;
  kind: ExerciseMediaPackIndexKind;
  attribution?: string;
}

export interface ExerciseMediaPackIndexParseResult {
  items: ExerciseMediaPackIndexItem[];
  errors: string[];
}

/** Максимум записей в индексе одного пака. */
export const PACK_INDEX_MAX_ITEMS = 20000;

const SAFE_PACK_ID_RE = /^[a-z0-9][a-z0-9-]*$/;
const KIND_BY_EXT: Record<string, ExerciseMediaPackIndexKind> = {
  gif: 'gif',
  png: 'png',
  jpg: 'jpg',
  webp: 'webp',
  glb: 'glb',
  json: 'json',
};

function resolveLimitMb(limitMb?: number): number {
  if (typeof limitMb === 'number' && Number.isFinite(limitMb) && limitMb > 0) return limitMb;
  return PACK_BUDGET_LIMITS.apkMaxMb;
}

function formatMb(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

/** Список паков (копии записей — каталог менять нельзя). */
export function listExerciseMediaPacks(): ExerciseMediaPack[] {
  return EXERCISE_MEDIA_PACKS.map((pack) => ({ ...pack }));
}

/** Пак по id или null, если такого нет. */
export function getExerciseMediaPack(id: string): ExerciseMediaPack | null {
  const found = EXERCISE_MEDIA_PACKS.find((pack) => pack.id === id);
  return found ? { ...found } : null;
}

/**
 * Бюджет пака для APK/PWA (§8.7):
 *  - policy 'desktop-only' → всегда запрещён для APK (только Windows/desktop);
 *  - оценка объёма > лимита → запрещён («не влезает в APK-бюджет»);
 *  - иначе — разрешён (но сам по себе не подключается: status 'metadata-only' + нужен opt-in).
 */
export function packBudgetReport(pack: ExerciseMediaPack, opts?: PackBudgetOptions): PackBudgetReport {
  const limitMb = resolveLimitMb(opts?.limitMb);
  const estimatedMb = pack.approxSizeMb;
  if (pack.policy === 'desktop-only') {
    return {
      allowed: false,
      estimatedMb,
      reason: `desktop-only: полный пак (≈${formatMb(estimatedMb)} МБ) не для APK/PWA — только Windows-версия (desktop) и внешняя загрузка (§8.7)`,
    };
  }
  if (estimatedMb > limitMb) {
    return {
      allowed: false,
      estimatedMb,
      reason: `не влезает в APK-бюджет: ≈${formatMb(estimatedMb)} МБ > лимит ${formatMb(limitMb)} МБ (§8.7: выборочно 2–4 МБ)`,
    };
  }
  return {
    allowed: true,
    estimatedMb,
    reason: `влезает в APK-бюджет: ≈${formatMb(estimatedMb)} МБ ≤ лимит ${formatMb(limitMb)} МБ (нужен явный opt-in, status: metadata-only)`,
  };
}

/** Папка пака (относительно корня репозитория): public/exercise-media/<id>. */
export function packFolderPath(packId: string): string {
  if (typeof packId !== 'string' || !SAFE_PACK_ID_RE.test(packId)) {
    throw new Error(`небезопасный id медиа-пака: «${String(packId)}»`);
  }
  return `public/exercise-media/${packId}`;
}

/**
 * Загружать ли медиа пака:
 *  - по умолчанию false (без явного userOptIn — никогда);
 *  - web/apk — только если пак разрешён бюджетом APK (policy не desktop-only и объём ≤ 4 МБ);
 *  - desktop — если пак разрешён бюджетом ИЛИ это desktop-only пак (Windows-версия).
 */
export function shouldLoadPackMedia(pack: ExerciseMediaPack, opts?: PackLoadOptions): boolean {
  if (!opts?.userOptIn) return false;
  const platform = opts.platform ?? 'web';
  const budgetAllowed = packBudgetReport(pack).allowed;
  if (platform === 'desktop') return budgetAllowed || pack.policy === 'desktop-only';
  return budgetAllowed;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function extensionOf(file: string): string {
  const slash = file.lastIndexOf('/');
  const base = slash >= 0 ? file.slice(slash + 1) : file;
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return '';
  return base.slice(dot + 1).toLowerCase();
}

function isKnownKind(value: string): value is ExerciseMediaPackIndexKind {
  return Object.prototype.hasOwnProperty.call(KIND_BY_EXT, value);
}

function isSafePackFile(file: unknown): file is string {
  if (typeof file !== 'string' || file.length === 0 || file.length > 512) return false;
  if (file.includes('\\') || file.includes('..') || file.startsWith('/')) return false;
  if (/^[A-Za-z]:/.test(file)) return false;
  if (/[?#\u0000-\u001f\u007f]/.test(file)) return false;
  const segments = file.split('/');
  if (segments.length === 0) return false;
  return segments.every((segment) => segment !== '' && segment !== '.' && segment !== '..');
}

/**
 * Строгий разбор index.json пака (строка JSON или уже разобранное значение).
 * Принимает массив записей или объект { items: [...] }.
 * Требования: id непустой и уникальный; name непустой; file — безопасный относительный путь
 * без '..', обратных слэшей, абсолютных/дисковых путей и query/hash; расширение только из
 * gif/png/jpg/webp/glb/json и совпадает с kind; attribution (если есть) — строка; ≤ 20000 записей.
 * Ошибочные записи пропускаются и попадают в errors; при ошибке корня/лимита items пуст.
 */
export function parseExerciseMediaPackIndex(raw: unknown): ExerciseMediaPackIndexParseResult {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      return {
        items: [],
        errors: [`невалидный JSON: ${e instanceof Error ? e.message : 'ошибка разбора'}`],
      };
    }
  }
  let list: unknown[];
  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (isRecord(parsed) && Array.isArray(parsed.items)) {
    list = parsed.items;
  } else {
    return { items: [], errors: ['ожидается массив записей или объект { items: [...] }'] };
  }
  if (list.length > PACK_INDEX_MAX_ITEMS) {
    return {
      items: [],
      errors: [`превышен лимит записей индекса: ${list.length} > ${PACK_INDEX_MAX_ITEMS}`],
    };
  }
  const items: ExerciseMediaPackIndexItem[] = [];
  const errors: string[] = [];
  const seenIds = new Set<string>();
  list.forEach((entry, index) => {
    const at = `строка ${index + 1}`;
    if (!isRecord(entry)) {
      errors.push(`${at}: запись должна быть объектом`);
      return;
    }
    const idRaw = entry.id;
    if (typeof idRaw !== 'string' || idRaw.trim() === '') {
      errors.push(`${at}: пустой или нестроковый id`);
      return;
    }
    const id = idRaw.trim();
    if (id.length > 128 || /[\u0000-\u001f/\\]/.test(id)) {
      errors.push(`${at}: недопустимый id «${id.slice(0, 40)}»`);
      return;
    }
    if (seenIds.has(id)) {
      errors.push(`${at}: дубликат id «${id}»`);
      return;
    }
    const nameRaw = entry.name;
    if (typeof nameRaw !== 'string' || nameRaw.trim() === '') {
      errors.push(`${at} (${id}): пустое или нестроковое name`);
      return;
    }
    const file = entry.file;
    if (!isSafePackFile(file)) {
      errors.push(`${at} (${id}): небезопасный или некорректный путь file`);
      return;
    }
    const ext = extensionOf(file);
    const kindFromExt = KIND_BY_EXT[ext];
    if (!kindFromExt) {
      errors.push(`${at} (${id}): неизвестное расширение файла «${ext || 'нет'}»`);
      return;
    }
    const kindRaw = entry.kind;
    if (typeof kindRaw !== 'string' || !isKnownKind(kindRaw)) {
      errors.push(`${at} (${id}): неизвестный kind`);
      return;
    }
    if (kindRaw !== kindFromExt) {
      errors.push(`${at} (${id}): kind «${kindRaw}» не совпадает с расширением «${kindFromExt}»`);
      return;
    }
    let attribution: string | undefined;
    if (entry.attribution !== undefined) {
      if (typeof entry.attribution !== 'string') {
        errors.push(`${at} (${id}): attribution должна быть строкой`);
        return;
      }
      const trimmed = entry.attribution.trim();
      if (trimmed) attribution = trimmed;
    }
    seenIds.add(id);
    const item: ExerciseMediaPackIndexItem = { id, name: nameRaw.trim(), file, kind: kindFromExt };
    if (attribution !== undefined) item.attribution = attribution;
    items.push(item);
  });
  return { items, errors };
}

/** Строка атрибуции пака: донор + лицензия + ссылка + текст атрибуции. */
export function buildPackAttributionText(pack: ExerciseMediaPack): string {
  return `${pack.name} (${pack.donorRepo}) — ${pack.license}; источник: ${pack.donorRepoUrl}. ${pack.attributionText}`;
}
