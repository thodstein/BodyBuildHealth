/**
 * photo-progress.ts — D-07: слоты ракурсов, календарь дней с фото, сравнение
 * двух записей и подбор кадров для time-lapse поверх StudioPhoto (photo-store.ts).
 *
 * Чистые функции без React и без хранилища: фото приходят готовыми из
 * photo-store, ключи и лимиты (he_body_photos_v1, 60 фото, 700 КБ) не меняются.
 */
import { type StudioPhotoSlot } from './photo-store';

/** Минимальная форма фото прогресса: id может отсутствовать у старых записей. */
export interface PhotoLike {
  id?: string;
  date: string;
  label?: string;
  src?: string;
  slot?: StudioPhotoSlot;
}

export const STUDIO_PHOTO_SLOTS: readonly StudioPhotoSlot[] = ['front', 'back', 'side'];

export const STUDIO_PHOTO_SLOT_LABEL_RU: Record<StudioPhotoSlot, string> = {
  front: 'Спереди',
  back: 'Сзади',
  side: 'Сбоку',
};

export function isStudioPhotoSlot(value: unknown): value is StudioPhotoSlot {
  return value === 'front' || value === 'back' || value === 'side';
}

/** Фото выбранного слота в порядке добавления (старые → новые). */
export function listPhotosBySlot(photos: readonly PhotoLike[], slot: StudioPhotoSlot): PhotoLike[] {
  if (!Array.isArray(photos)) return [];
  return photos.filter((photo) => photo && photo.slot === slot);
}

/* ── Дни с фото ────────────────────────────────────────────────────────── */

export interface PhotoDay {
  date: string;
  count: number;
  slots: StudioPhotoSlot[];
  photoIds: string[];
  /** id фото для обложки дня (последнее с изображением, иначе последнее). */
  coverId: string | null;
}

export interface PhotoDayOptions {
  /** null/undefined — все фото без фильтра по ракурсу. */
  slot?: StudioPhotoSlot | null;
}

/** Дни с фото (новые сверху), сгруппированные по дате. */
export function listPhotoDays(photos: readonly PhotoLike[], options?: PhotoDayOptions): PhotoDay[] {
  if (!Array.isArray(photos)) return [];
  const slot = options?.slot ?? null;
  const byDate = new Map<string, PhotoLike[]>();
  for (const photo of photos) {
    if (!photo || typeof photo.date !== 'string') continue;
    const date = photo.date.trim();
    if (!date) continue;
    if (slot && photo.slot !== slot) continue;
    const list = byDate.get(date);
    if (list) list.push(photo);
    else byDate.set(date, [photo]);
  }
  return [...byDate.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, list]) => {
      const slots = STUDIO_PHOTO_SLOTS.filter((s) => list.some((p) => p.slot === s));
      const withSrc = [...list].reverse().find((p) => typeof p.src === 'string' && p.src.length > 0);
      const cover = withSrc ?? list[list.length - 1];
      return {
        date,
        count: list.length,
        slots,
        photoIds: list.map((p) => p.id).filter((id): id is string => typeof id === 'string'),
        coverId: cover?.id ?? null,
      };
    });
}

/* ── Сравнение двух записей ────────────────────────────────────────────── */

export interface PhotoQuery {
  id?: string;
  date?: string;
  slot?: StudioPhotoSlot;
}

/** Найти фото по id, иначе по дате (и слоту, если задан); последнее добавленное. */
export function findStudioPhoto(photos: readonly PhotoLike[], query: PhotoQuery | null | undefined): PhotoLike | null {
  if (!Array.isArray(photos) || !query) return null;
  const id = typeof query.id === 'string' ? query.id.trim() : '';
  if (id) {
    const byId = photos.find((p) => p && p.id === id);
    if (byId) return byId;
  }
  const date = typeof query.date === 'string' ? query.date.trim() : '';
  if (!date) return null;
  const matches = photos.filter((p) => p && p.date === date && (!query.slot || p.slot === query.slot));
  return matches.length > 0 ? matches[matches.length - 1] : null;
}

export interface PhotoComparison {
  from: PhotoLike;
  to: PhotoLike;
  /** Разница дат в календарных днях (to − from, всегда ≥ 0). */
  daysBetween: number;
  hasBothImages: boolean;
}

function isoDayNumber(iso: unknown): number | null {
  if (typeof iso !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const t = Date.UTC(year, month - 1, day);
  if (!Number.isFinite(t)) return null;
  const check = new Date(t);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    return null;
  }
  return Math.round(t / 86_400_000);
}

/** Разница календарных дней между ISO-датами (to − from), null при невалидной дате. */
export function daysBetweenPhotoDates(fromIso: string, toIso: string): number | null {
  const from = isoDayNumber(fromIso);
  const to = isoDayNumber(toIso);
  if (from === null || to === null) return null;
  return to - from;
}

/**
 * Сравнить две записи (по id или по дате+слоту). Записи упорядочиваются
 * хронологически: `from` — более ранняя, `to` — более поздняя. Нет одной из
 * записей → null.
 */
export function compareStudioPhotos(
  photos: readonly PhotoLike[],
  fromQuery: PhotoQuery | null | undefined,
  toQuery: PhotoQuery | null | undefined,
): PhotoComparison | null {
  const first = findStudioPhoto(photos, fromQuery);
  const second = findStudioPhoto(photos, toQuery);
  if (!first || !second) return null;
  const firstDay = isoDayNumber(first.date);
  const secondDay = isoDayNumber(second.date);
  let from = first;
  let to = second;
  if (firstDay !== null && secondDay !== null && firstDay > secondDay) {
    from = second;
    to = first;
  }
  const daysBetween = firstDay !== null && secondDay !== null ? Math.abs(secondDay - firstDay) : 0;
  return {
    from,
    to,
    daysBetween,
    hasBothImages: Boolean(from.src && to.src),
  };
}

/* ── Time-lapse ────────────────────────────────────────────────────────── */

export interface TimeLapseFrame {
  id: string;
  date: string;
  src: string;
  label?: string;
}

/**
 * Кадры time-lapse для слота: по одному фото (последнему добавленному) на дату,
 * только с изображением, в хронологическом порядке (старые → новые).
 */
export function buildTimeLapseFrames(photos: readonly PhotoLike[], slot: StudioPhotoSlot): TimeLapseFrame[] {
  if (!Array.isArray(photos)) return [];
  const byDate = new Map<string, PhotoLike>();
  for (const photo of photos) {
    if (!photo || photo.slot !== slot) continue;
    if (typeof photo.src !== 'string' || !photo.src) continue;
    const date = typeof photo.date === 'string' ? photo.date.trim() : '';
    if (!date) continue;
    byDate.set(date, photo);
  }
  return [...byDate.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, photo]) => {
      const frame: TimeLapseFrame = { id: photo.id ?? `${date}-${slot}`, date, src: photo.src as string };
      if (photo.label) frame.label = photo.label;
      return frame;
    });
}

/* ── Календарь ─────────────────────────────────────────────────────────── */

export interface PhotoCalendarDay {
  date: string;
  /** День месяца 1..31. */
  day: number;
  count: number;
  slots: StudioPhotoSlot[];
}

export interface PhotoCalendarMonth {
  /** 'YYYY-MM'. */
  monthKey: string;
  year: number;
  /** 0..11. */
  monthIndex: number;
  /** Ячейки с понедельника: null — выравнивание до/после дней месяца. */
  cells: Array<PhotoCalendarDay | null>;
  daysWithPhotos: number;
}

export interface PhotoCalendarMonthRef {
  key: string;
  year: number;
  monthIndex: number;
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** Сетка месяца (неделя с понедельника) с отметками дней, где есть фото слота. */
export function buildPhotoCalendarMonth(
  year: number,
  monthIndex: number,
  photos: readonly PhotoLike[],
  slot?: StudioPhotoSlot | null,
): PhotoCalendarMonth {
  if (!Number.isInteger(year) || !Number.isInteger(monthIndex) || monthIndex < 0 || monthIndex > 11) {
    return { monthKey: '', year, monthIndex, cells: [], daysWithPhotos: 0 };
  }
  const monthKey = `${String(year).padStart(4, '0')}-${pad2(monthIndex + 1)}`;
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const firstDow = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  const leading = (firstDow + 6) % 7;

  const byDate = new Map<string, PhotoLike[]>();
  if (Array.isArray(photos)) {
    for (const photo of photos) {
      if (!photo || typeof photo.date !== 'string') continue;
      if (slot && photo.slot !== slot) continue;
      if (!photo.date.startsWith(`${monthKey}-`)) continue;
      const list = byDate.get(photo.date);
      if (list) list.push(photo);
      else byDate.set(photo.date, [photo]);
    }
  }

  const cells: Array<PhotoCalendarDay | null> = [];
  for (let i = 0; i < leading; i += 1) cells.push(null);
  let daysWithPhotos = 0;
  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = `${monthKey}-${pad2(day)}`;
    const list = byDate.get(date) ?? [];
    if (list.length > 0) daysWithPhotos += 1;
    cells.push({
      date,
      day,
      count: list.length,
      slots: STUDIO_PHOTO_SLOTS.filter((s) => list.some((p) => p.slot === s)),
    });
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return { monthKey, year, monthIndex, cells, daysWithPhotos };
}

/** Месяцы, в которых есть фото (новые сверху). Фильтр по слоту опционален. */
export function listPhotoMonths(photos: readonly PhotoLike[], slot?: StudioPhotoSlot | null): PhotoCalendarMonthRef[] {
  if (!Array.isArray(photos)) return [];
  const seen = new Map<string, PhotoCalendarMonthRef>();
  for (const photo of photos) {
    if (!photo || typeof photo.date !== 'string') continue;
    if (slot && photo.slot !== slot) continue;
    const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(photo.date.trim());
    if (!m) continue;
    const year = Number(m[1]);
    const monthIndex = Number(m[2]) - 1;
    if (monthIndex < 0 || monthIndex > 11) continue;
    const key = `${m[1]}-${m[2]}`;
    if (!seen.has(key)) seen.set(key, { key, year, monthIndex });
  }
  return [...seen.values()].sort((a, b) => b.key.localeCompare(a.key));
}
