/**
 * profile-store.ts — синхронизация профиля с дочерними модулями.
 * ПОСЛЕ миграции на UnifiedSettings: все sync-функции пишут ТОЛЬКО в общее хранилище.
 * Diary-данные (вес, замеры, давление) остаются в отдельных localStorage.
 */

import {
  saveWeightPhotos,
  getWeightPhotos,
  deleteWeightPhotos,
  cleanupOldWeightPhotos,
  migrateWeightPhotosFromLocalStorage,
} from './weight-photo-store';

/* ── localStorage keys (diary only) ── */
const KEYS = {
  weight: 'he_weight_log',
  weightArchive: 'he_weight_log_archive',
  weightMigrated: 'he_weight_log_migrated_v1',
  // measurements: 'he_measurements_log', // DEPRECATED: merged into weight log
  bp: 'he_bp_diary',
  nutrition: 'he_nutrition_profile',
} as const;

export const WEIGHT_LOG_KEY = KEYS.weight;

/* ── Weight / Measurement helpers (diary, not profile) ── */
export interface WeightEntry {
  date: string;
  weight: number;
  bodyFat?: number; // % жира
  waistCm?: number; // талия, см
  chestCm?: number; // грудь, см
  hipCm?: number; // бедра, см
  shoulderCm?: number; // плечи, см
  bicepCm?: number; // бицепс, см (среднее/общее)
  bicepLeftCm?: number; // бицепс левый, см
  bicepRightCm?: number; // бицепс правый, см
  thighCm?: number; // бедро, см (среднее/общее)
  thighLeftCm?: number; // бедро левое, см
  thighRightCm?: number; // бедро правое, см
  calfCm?: number; // икры, см (среднее/общее)
  calfLeftCm?: number; // икра левая, см
  calfRightCm?: number; // икра правая, см
  neckCm?: number; // шея, см
  forearmCm?: number; // предплечье, см (среднее/общее)
  forearmLeftCm?: number; // предплечье левое, см
  forearmRightCm?: number; // предплечье правое, см
  muscleMass?: number; // мышечная масса, кг
  waterMass?: number; // вода, %
  notes?: string; // заметка
  photos?: string[]; // base64/dataURL фото
  timeOfDay?: 'morning' | 'evening'; // время суток замера (макс 5, до 2Мб каждое)
}

const num = (v: unknown): number | undefined => {
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};
const clampOpt = (v: number | undefined, min: number, max: number): number | undefined =>
  v === undefined ? undefined : Math.min(max, Math.max(min, v));

/** Нормализация одной записи: числа, фильтр NaN-веса, строка даты. Кламует диапазоны к правдоподобным (P0). */
export function normalizeWeightEntry(e: any): WeightEntry | null {
  if (!e || typeof e.date !== 'string' || !e.date) return null;
  const rawW = num(e.weight);
  if (rawW === undefined || rawW <= 0) return null;
  const weight = clampOpt(rawW, 20, 400);
  if (weight === undefined || weight <= 0) return null;
  return {
    date: e.date,
    weight,
    bodyFat: clampOpt(num(e.bodyFat), 0, 80),
    waistCm: clampOpt(num(e.waistCm), 20, 250),
    chestCm: clampOpt(num(e.chestCm), 20, 250),
    hipCm: clampOpt(num(e.hipCm), 20, 300),
    shoulderCm: clampOpt(num(e.shoulderCm), 20, 250),
    bicepCm: clampOpt(num(e.bicepCm), 10, 100),
    bicepLeftCm: clampOpt(num(e.bicepLeftCm), 10, 100),
    bicepRightCm: clampOpt(num(e.bicepRightCm), 10, 100),
    thighCm: clampOpt(num(e.thighCm), 20, 150),
    thighLeftCm: clampOpt(num(e.thighLeftCm), 20, 150),
    thighRightCm: clampOpt(num(e.thighRightCm), 20, 150),
    calfCm: clampOpt(num(e.calfCm), 15, 100),
    calfLeftCm: clampOpt(num(e.calfLeftCm), 15, 100),
    calfRightCm: clampOpt(num(e.calfRightCm), 15, 100),
    neckCm: clampOpt(num(e.neckCm), 20, 80),
    forearmCm: clampOpt(num(e.forearmCm), 10, 80),
    forearmLeftCm: clampOpt(num(e.forearmLeftCm), 10, 80),
    forearmRightCm: clampOpt(num(e.forearmRightCm), 10, 80),
    muscleMass: clampOpt(num(e.muscleMass), 10, 200),
    waterMass: clampOpt(num(e.waterMass), 0, 80),
    notes: typeof e.notes === 'string' && e.notes ? e.notes.slice(0, 500) : undefined,
    photos: Array.isArray(e.photos) ? e.photos.filter((p: any) => typeof p === 'string').slice(0, 5) : undefined,
    timeOfDay: e.timeOfDay === 'morning' || e.timeOfDay === 'evening' ? e.timeOfDay : undefined,
  };
}

export function getWeightLog(): WeightEntry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEYS.weight) || '[]');
    return Array.isArray(raw) ? raw.map(normalizeWeightEntry).filter((e): e is WeightEntry => e !== null) : [];
  } catch {
    return [];
  }
}

/** Асинхронная версия: подгружает фото из IndexedDB. */
export async function getWeightLogWithPhotos(): Promise<WeightEntry[]> {
  const entries = getWeightLog();
  for (const entry of entries) {
    if (entry.date) {
      const photos = await getWeightPhotos(entry.date);
      if (photos && photos.length > 0) entry.photos = photos;
    }
  }
  return entries;
}

function readRawKey(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function restoreRawKey(key: string, raw: string | null): void {
  try {
    if (raw === null) localStorage.removeItem(key);
    else localStorage.setItem(key, raw);
  } catch {
    /* quota — прежнее значение восстановить не удалось */
  }
}

/** Убрать base64-фото из записи перед записью в localStorage (фото живут в IndexedDB). */
function withoutPhotos(entry: WeightEntry): WeightEntry {
  const { photos: _photos, ...rest } = entry;
  return rest;
}

function planWeightLogSave(log: WeightEntry[]): {
  deduped: WeightEntry[];
  trimmed: WeightEntry[];
  overflow: WeightEntry[];
} {
  const byDate = new Map<string, WeightEntry>();
  for (const e of log) {
    const n = normalizeWeightEntry(e);
    if (n) byDate.set(n.date, n);
  }
  const deduped = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  return {
    deduped,
    trimmed: deduped.slice(-365),
    overflow: deduped.slice(0, Math.max(0, deduped.length - 365)),
  };
}

/**
 * Записать вытесненные записи в архив (без base64-фото) ДО усечения основного лога.
 * Бросает при ошибке записи/read-back: вызывающий не должен трогать основной лог.
 * Возвращает снимок прежнего значения архива для отката.
 */
function writeWeightArchive(overflow: WeightEntry[]): { prevRaw: string | null } {
  const prevRaw = readRawKey(KEYS.weightArchive);
  const arcByDate = new Map<string, WeightEntry>();
  for (const e of [...getWeightLogArchived(), ...overflow]) {
    if (e && e.date) arcByDate.set(e.date, withoutPhotos(e));
  }
  const nextRaw = JSON.stringify([...arcByDate.values()]);
  try {
    localStorage.setItem(KEYS.weightArchive, nextRaw);
    if (localStorage.getItem(KEYS.weightArchive) !== nextRaw) throw new Error('weight archive write failed');
  } catch (err) {
    restoreRawKey(KEYS.weightArchive, prevRaw);
    throw err;
  }
  return { prevRaw };
}

/** Даты, фото которых нельзя удалять: живой лог + архив. */
function collectWeightPhotoDates(trimmed: WeightEntry[]): Set<string> {
  const keep = new Set(trimmed.map((e) => e.date));
  for (const e of getWeightLogArchived()) if (e.date) keep.add(e.date);
  return keep;
}

/**
 * Сохранение лога: дедупликация по дате, сортировка по дате (asc),
 * обрезка до 365 самых СВЕЖИХ записей; старшие уходят в архив.
 * Фото хранятся в IndexedDB (weight-photo-store), в localStorage — только метаданные.
 * Архив пишется первым (без base64-фото): при его сбое основной лог не усекается.
 * Устойчив к любому порядку входящего массива.
 */
export async function saveWeightLog(log: WeightEntry[]): Promise<void> {
  const { deduped, trimmed, overflow } = planWeightLogSave(log);

  // Архив старших записей — до усечения основного лога: quota-ошибка архивa
  // прерывает сохранение, старые записи остаются в логе целиком.
  const archiveSnap = overflow.length > 0 ? writeWeightArchive(overflow) : null;

  // Сначала фиксируем канонические записи в localStorage: при quota-ошибке
  // IndexedDB не трогаем, старые фото остаются на месте.
  const forStorage = trimmed.map(withoutPhotos);
  const prevRaw = readRawKey(KEYS.weight);
  const nextRaw = JSON.stringify(forStorage);
  try {
    localStorage.setItem(KEYS.weight, nextRaw);
    if (localStorage.getItem(KEYS.weight) !== nextRaw) throw new Error('weight log write failed');
  } catch (err) {
    if (archiveSnap) restoreRawKey(KEYS.weightArchive, archiveSnap.prevRaw);
    restoreRawKey(KEYS.weight, prevRaw);
    throw err;
  }

  try {
    // Фото новых/обновлённых записей (включая ушедшие в архив) — после успешной
    // записи метаданных; в localStorage и архиве base64 не храним.
    for (const entry of deduped) {
      if (entry.photos && entry.photos.length > 0) {
        await saveWeightPhotos(entry.date, entry.photos);
      }
    }
  } catch (err) {
    // Метаданные уже записались, но фото — нет: возвращаем прежний лог и архив,
    // старые фото ещё не удалены (cleanup идёт последним).
    restoreRawKey(KEYS.weight, prevRaw);
    if (archiveSnap) restoreRawKey(KEYS.weightArchive, archiveSnap.prevRaw);
    throw err;
  }
  // Удаляем фото для дат, которых нет ни в trimmed, ни в архиве.
  // Метаданные уже зафиксированы: сбой уборки оставляет лишь осиротевшие фото.
  try {
    await cleanupOldWeightPhotos(collectWeightPhotoDates(trimmed));
  } catch {
    /* ignore */
  }
}

/** Записи старше 365 дней, вынесенные из основного лога (без фото-раздувания). */
export function getWeightLogArchived(): WeightEntry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEYS.weightArchive) || '[]');
    return Array.isArray(raw) ? raw.map(normalizeWeightEntry).filter((e): e is WeightEntry => e !== null) : [];
  } catch {
    return [];
  }
}

/**
 * Синхронная каноническая запись: дедуп по дате, сортировка asc, обрезка до 365
 * (старшие в архив без фото). Без IndexedDB-фото — для точечных апдейтов
 * (чек-ин, замеры), где важно гарантировать персистентность до возврата.
 * При ошибке записи архива или лога бросает, не усекая лог.
 */
export function saveWeightLogSync(log: WeightEntry[]): void {
  const { trimmed, overflow } = planWeightLogSave(log);
  const archiveSnap = overflow.length > 0 ? writeWeightArchive(overflow) : null;
  const forStorage = trimmed.map(withoutPhotos);
  const prevRaw = readRawKey(KEYS.weight);
  const nextRaw = JSON.stringify(forStorage);
  try {
    localStorage.setItem(KEYS.weight, nextRaw);
    if (localStorage.getItem(KEYS.weight) !== nextRaw) throw new Error('weight log write failed');
  } catch (err) {
    if (archiveSnap) restoreRawKey(KEYS.weightArchive, archiveSnap.prevRaw);
    restoreRawKey(KEYS.weight, prevRaw);
    throw err;
  }
}

/* ── Однократная миграция legacy-дублей веса/замеров в канонический лог ── */

/**
 * Сливает legacy-хранилища (he_measurements, he_body_comp, he_weight_log_entries,
 * he_measurements_log, he_nutrition_v2.weightHistory) в канонический he_weight_log.
 * Выполняется один раз (флаг he_weight_log_migrated_v1), приоритет — уже
 * существующие канонические записи. Чистые функции без React.
 */
export async function migrateWeightLogLegacy(): Promise<void> {
  try {
    if (localStorage.getItem(KEYS.weightMigrated)) return;
    const log = await getWeightLog();
    const byDate = new Map<string, Partial<WeightEntry>>();
    for (const e of log) if (e && e.date) byDate.set(e.date, { ...e });

    const merge = (date: string, patch: Partial<WeightEntry>) => {
      if (!date) return;
      const existing = byDate.get(date) || {};
      // Каноническая запись имеет приоритет: legacy-поля применяются только
      // для незаполненных ключей; undefined-поля не затирают данные.
      const clean: Partial<WeightEntry> = {};
      for (const [k, v] of Object.entries(patch)) {
        if (v === undefined) continue;
        if ((existing as Record<string, unknown>)[k] !== undefined) continue;
        (clean as Record<string, unknown>)[k] = v;
      }
      byDate.set(date, { ...existing, ...clean, date });
    };

    let removeMeasurements = false;
    let removeBodyComp = false;

    // 1) he_measurements (BodyMeasurement: weightKg, bodyFatPercent, neckCm...)
    try {
      const raw = JSON.parse(localStorage.getItem('he_measurements') || '[]');
      if (Array.isArray(raw)) {
        for (const m of raw) {
          if (!m || !m.date) continue;
          const hasData = m.weightKg > 0 || m.bodyFatPercent > 0 || m.waistCm > 0 || m.chestCm > 0;
          if (!hasData) continue;
          merge(m.date, {
            weight: Number(m.weightKg) > 0 ? Number(m.weightKg) : undefined,
            bodyFat: Number(m.bodyFatPercent) > 0 ? Number(m.bodyFatPercent) : undefined,
            neckCm: Number(m.neckCm) > 0 ? Number(m.neckCm) : undefined,
            chestCm: Number(m.chestCm) > 0 ? Number(m.chestCm) : undefined,
            hipCm: Number(m.hipCm) > 0 ? Number(m.hipCm) : undefined,
            shoulderCm: Number(m.shoulderCm) > 0 ? Number(m.shoulderCm) : undefined,
            bicepLeftCm: Number(m.armLeftCm) > 0 ? Number(m.armLeftCm) : undefined,
            bicepRightCm: Number(m.armRightCm) > 0 ? Number(m.armRightCm) : undefined,
            forearmLeftCm: Number(m.forearmLeftCm) > 0 ? Number(m.forearmLeftCm) : undefined,
            forearmRightCm: Number(m.forearmRightCm) > 0 ? Number(m.forearmRightCm) : undefined,
            waistCm: Number(m.waistCm) > 0 ? Number(m.waistCm) : undefined,
            thighLeftCm: Number(m.thighLeftCm) > 0 ? Number(m.thighLeftCm) : undefined,
            thighRightCm: Number(m.thighRightCm) > 0 ? Number(m.thighRightCm) : undefined,
            calfLeftCm: Number(m.calfLeftCm) > 0 ? Number(m.calfLeftCm) : undefined,
            calfRightCm: Number(m.calfRightCm) > 0 ? Number(m.calfRightCm) : undefined,
            notes: typeof m.notes === 'string' ? m.notes : undefined,
          });
        }
        removeMeasurements = true;
      }
    } catch {
      /* ignore */
    }

    // 2) he_body_comp (BodyCompEntry: weightKg, bodyFatPercent, measurements{...})
    try {
      const raw = JSON.parse(localStorage.getItem('he_body_comp') || '[]');
      if (Array.isArray(raw)) {
        for (const e of raw) {
          if (!e || !e.date) continue;
          if (Number(e.weightKg) <= 0) continue;
          const ms = e.measurements || {};
          merge(e.date, {
            weight: Number(e.weightKg),
            bodyFat: Number(e.bodyFatPercent) > 0 ? Number(e.bodyFatPercent) : undefined,
            chestCm: Number(ms.chestCm) > 0 ? Number(ms.chestCm) : undefined,
            waistCm: Number(ms.waistCm) > 0 ? Number(ms.waistCm) : undefined,
            hipCm: Number(ms.hipCm) > 0 ? Number(ms.hipCm) : undefined,
            bicepCm: Number(ms.armCm) > 0 ? Number(ms.armCm) : undefined,
            thighCm: Number(ms.thighCm) > 0 ? Number(ms.thighCm) : undefined,
            calfCm: Number(ms.calfCm) > 0 ? Number(ms.calfCm) : undefined,
            neckCm: Number(ms.neckCm) > 0 ? Number(ms.neckCm) : undefined,
            notes: typeof e.notes === 'string' ? e.notes : undefined,
          });
        }
        removeBodyComp = true;
      }
    } catch {
      /* ignore */
    }

    // 3) he_weight_log_entries ({date, weight}) — зеркало из планировщика питания
    try {
      const raw = JSON.parse(localStorage.getItem('he_weight_log_entries') || '[]');
      if (Array.isArray(raw)) {
        for (const e of raw) {
          if (!e || !e.date || !(Number(e.weight) > 0)) continue;
          merge(e.date, { weight: Number(e.weight) });
        }
      }
    } catch {
      /* ignore */
    }

    // 4) he_nutrition_v2.weightHistory ({date, kg})
    try {
      const raw = JSON.parse(localStorage.getItem('he_nutrition_v2') || '{}');
      const hist = raw?.weightHistory;
      if (Array.isArray(hist)) {
        for (const e of hist) {
          if (!e || !e.date || !(Number(e.kg) > 0)) continue;
          merge(e.date, { weight: Number(e.kg) });
        }
      }
    } catch {
      /* ignore */
    }

    const merged = [...byDate.entries()]
      .map(([date, e]) => ({ date, ...e }) as WeightEntry)
      .filter((e) => Number.isFinite(e.weight))
      .sort((a, b) => b.date.localeCompare(a.date));
    // Сохраняем не только при появлении новых записей, но и при изменении полей
    // существующих (legacy-замеры на даты канонических записей).
    if (merged.length !== log.length || JSON.stringify(merged) !== JSON.stringify(log)) {
      await saveWeightLog(merged);
    }
    // Legacy-ключи удаляем только после успешной записи канонического лога:
    // при quota-сбое saveWeightLog данные остаются в legacy-хранилищах и миграция повторится.
    if (removeMeasurements) localStorage.removeItem('he_measurements');
    if (removeBodyComp) localStorage.removeItem('he_body_comp');
    localStorage.setItem(KEYS.weightMigrated, '1');
  } catch {
    /* quota/parse — silent, повторится при следующем открытии */
  }
}

/* ── DEPRECATED: measurements log merged into weight log ── */
export interface MeasurementEntry {
  date: string;
  waistCm: number;
  chestCm: number;
  hipCm: number;
  shoulderCm: number;
  bicepCm: number;
  thighCm: number;
  neckCm: number;
  forearmCm: number;
  bodyFat: number;
}
/** @deprecated Use getWeightLog() instead. Returns measurements extracted from weight log. */
export function getMeasurementsLog(): MeasurementEntry[] {
  const weightLog = getWeightLog();
  return weightLog
    .filter(
      (e) =>
        e.waistCm !== undefined ||
        e.chestCm !== undefined ||
        e.hipCm !== undefined ||
        e.bicepCm !== undefined ||
        e.thighCm !== undefined ||
        e.neckCm !== undefined ||
        e.forearmCm !== undefined ||
        e.shoulderCm !== undefined ||
        e.bodyFat !== undefined,
    )
    .map((e) => ({
      date: e.date,
      waistCm: e.waistCm || 0,
      chestCm: e.chestCm || 0,
      hipCm: e.hipCm || 0,
      shoulderCm: e.shoulderCm || 0,
      bicepCm: e.bicepCm || 0,
      thighCm: e.thighCm || 0,
      neckCm: e.neckCm || 0,
      forearmCm: e.forearmCm || 0,
      bodyFat: e.bodyFat || 0,
    }));
}
/** @deprecated Use saveWeightLog() instead. Merges measurements into weight log. */
export async function saveMeasurementsLog(log: MeasurementEntry[]): Promise<void> {
  const weightLog = getWeightLog();
  const byDate = new Map(weightLog.map((e) => [e.date, e]));
  for (const m of log) {
    const existing = byDate.get(m.date);
    if (!existing) continue;
    byDate.set(m.date, {
      ...existing,
      waistCm: m.waistCm ?? existing.waistCm,
      chestCm: m.chestCm ?? existing.chestCm,
      hipCm: m.hipCm ?? existing.hipCm,
      bicepCm: m.bicepCm ?? existing.bicepCm,
      thighCm: m.thighCm ?? existing.thighCm,
      neckCm: m.neckCm ?? existing.neckCm,
      forearmCm: m.forearmCm ?? existing.forearmCm,
      bodyFat: m.bodyFat ?? existing.bodyFat,
    });
  }
  await saveWeightLog([...byDate.values()]);
}
