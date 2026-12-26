/**
 * arm-weekly-checkin.engine.ts — P1-10: недельный чек-ин арм-атлета.
 *
 * Закрывает остаток профессионального контура: план-факт по сетам уже есть
 * (arm-plan-feedback), но самооценка (вес/сон/энергия/боль) жила только в голове.
 * Здесь: хранение чек-инов (кап 26 = полгода), тренд веса (слишком быстро/медленно),
 * средняя боль/энергия последних недель и честные строки. Боль ≥4 две недели подряд
 * — сигнал разгрузки (потребитель: билдер, `checkins` → первая неделя разгрузочная).
 *
 * Формат: чистые функции + storage-хелперы (прецедент arm-force-history.store).
 */
import type { ArmWeeklyCheckin } from './arm-types';
import { armConsentGranted } from './arm-consent';
import { isIsoDate } from '../../core/local-date';

export const ARM_CHECKIN_KEY = 'he_arm_checkins_v1';
export const ARM_CHECKIN_CAP = 26;

/** Боль в чек-ине: когда/где/красные флаги (P1-2 — замкнутый контур боли). */
export type ArmPainTiming = 'before' | 'during' | 'morning';
export type ArmPainRegion = 'elbow' | 'wrist' | 'shoulder';
export type ArmPainRedFlagId = 'night_pain' | 'sharp_pain' | 'numbness' | 'weakness' | 'swelling' | 'locking' | 'fever';

export const ARM_PAIN_TIMINGS: readonly ArmPainTiming[] = ['before', 'during', 'morning'];
export const ARM_PAIN_REGIONS: readonly ArmPainRegion[] = ['elbow', 'wrist', 'shoulder'];
export const ARM_PAIN_RED_FLAG_IDS: readonly ArmPainRedFlagId[] = [
  'night_pain',
  'sharp_pain',
  'numbness',
  'weakness',
  'swelling',
  'locking',
  'fever',
];

export interface ArmWeeklyCheckinPainFields {
  painTiming?: ArmPainTiming;
  painRegion?: ArmPainRegion;
  redFlags?: ArmPainRedFlagId[];
}

/** Чек-ин с опциональными полями боли; новые поля добавляются только если валидны. */
export type ArmWeeklyCheckinWithPain = ArmWeeklyCheckin & ArmWeeklyCheckinPainFields;

function isCheckin(v: any): v is ArmWeeklyCheckin {
  return (
    !!v &&
    typeof v === 'object' &&
    typeof v.id === 'string' &&
    v.id.length > 0 &&
    Number.isInteger(Number(v.week)) &&
    Number(v.week) >= 1 &&
    typeof v.dateIso === 'string' &&
    isIsoDate(v.dateIso)
  );
}

function cleanEntry(raw: any): ArmWeeklyCheckinWithPain | null {
  if (!isCheckin(raw)) return null;
  // null/''/undefined — это «поле не заполнено», а не 0 (Number(null) === 0
  // раньше превращал пустой сон/энергию/боль в ноль и давал ложный energyWarn).
  const num = (v: any, min: number, max: number): number | undefined => {
    if (v === null || v === undefined) return undefined;
    if (typeof v === 'string' && v.trim() === '') return undefined;
    if (typeof v !== 'number' && typeof v !== 'string') return undefined;
    const n = Number(v);
    return Number.isFinite(n) && n >= min && n <= max ? Math.round(n * 10) / 10 : undefined;
  };
  const weightKg = num(raw.weightKg, 20, 300);
  const sleepHours = num(raw.sleepHours, 0, 16);
  const energy010 = num(raw.energy010, 0, 10);
  const elbowPain010 = num(raw.elbowPain010, 0, 10);
  const src = raw as any;
  const painTiming =
    typeof src.painTiming === 'string' && (ARM_PAIN_TIMINGS as readonly string[]).includes(src.painTiming)
      ? (src.painTiming as ArmPainTiming)
      : undefined;
  const painRegion =
    typeof src.painRegion === 'string' && (ARM_PAIN_REGIONS as readonly string[]).includes(src.painRegion)
      ? (src.painRegion as ArmPainRegion)
      : undefined;
  const redFlags: ArmPainRedFlagId[] = [];
  if (Array.isArray(src.redFlags)) {
    for (const item of src.redFlags) {
      if (typeof item !== 'string') continue;
      const id = item.trim();
      if (!(ARM_PAIN_RED_FLAG_IDS as readonly string[]).includes(id)) continue;
      if (redFlags.includes(id as ArmPainRedFlagId)) continue;
      if (redFlags.length >= ARM_PAIN_RED_FLAG_IDS.length) break;
      redFlags.push(id as ArmPainRedFlagId);
    }
  }
  return {
    id: String(raw.id),
    week: Number(raw.week),
    dateIso: String(raw.dateIso),
    ...(weightKg != null ? { weightKg } : {}),
    ...(sleepHours != null ? { sleepHours } : {}),
    ...(energy010 != null ? { energy010 } : {}),
    ...(elbowPain010 != null ? { elbowPain010 } : {}),
    ...(typeof raw.note === 'string' && raw.note.trim() ? { note: raw.note.trim().slice(0, 300) } : {}),
    ...(painTiming ? { painTiming } : {}),
    ...(painRegion ? { painRegion } : {}),
    ...(redFlags.length ? { redFlags } : {}),
  };
}

/** Сырое чтение чек-инов без consent-гейта (внутреннее: load гейтит, remove — no-op). */
function loadArmCheckinsRaw(): ArmWeeklyCheckinWithPain[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(ARM_CHECKIN_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(arr)) return [];
    return arr
      .map(cleanEntry)
      .filter((x): x is ArmWeeklyCheckinWithPain => !!x)
      .sort((a, b) => (a.dateIso < b.dateIso ? 1 : -1))
      .slice(0, ARM_CHECKIN_CAP);
  } catch {
    return [];
  }
}

export function loadArmCheckins(): ArmWeeklyCheckinWithPain[] {
  // Явное согласие (`he_arm_consent_v1='1'`), как у остальных health-store хаба.
  if (!armConsentGranted()) return [];
  return loadArmCheckinsRaw();
}

/**
 * Upsert по неделе (повторный чек-ин недели заменяет старый), кап 26, порядок — новейшие.
 * [] = не сохранено (нет согласия или хранилище недоступно).
 */
export function saveArmCheckin(entry: ArmWeeklyCheckinWithPain): ArmWeeklyCheckinWithPain[] {
  if (!armConsentGranted()) return [];
  try {
    if (typeof localStorage === 'undefined') return [];
  } catch {
    return [];
  }
  // Некорректная запись не сохраняется (раньше fallback `|| entry` писал сырой мусор).
  const clean = cleanEntry(entry);
  if (!clean) return [];
  const next = [clean, ...loadArmCheckins().filter((c) => c.week !== clean.week)]
    .sort((a, b) => (a.dateIso < b.dateIso ? 1 : -1))
    .slice(0, ARM_CHECKIN_CAP);
  try {
    localStorage.setItem(ARM_CHECKIN_KEY, JSON.stringify(next));
  } catch {
    return [];
  }
  return next;
}

/**
 * Удалить чек-ин. `null` = не удалено (нет согласия или сбой хранилища) —
 * без согласия сырые записи не отдаются наружу; иначе новый список.
 */
export function removeArmCheckin(id: string): ArmWeeklyCheckinWithPain[] | null {
  if (!armConsentGranted()) return null;
  const prev = loadArmCheckins();
  const next = prev.filter((c) => c.id !== id);
  try {
    if (typeof localStorage === 'undefined') return null;
    localStorage.setItem(ARM_CHECKIN_KEY, JSON.stringify(next));
  } catch {
    return null;
  }
  return next;
}

export function clearArmCheckins(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(ARM_CHECKIN_KEY);
  } catch {
    /* noop */
  }
}

/* ── Тренд ───────────────────────────────────────────────────────────────── */

export interface ArmCheckinTrend {
  weeks: number;
  weightDeltaKg: number | null;
  weeklyRatePct: number | null;
  rateStatus: 'on_track' | 'too_fast' | 'too_slow' | 'no_data';
  painAvgLast2: number | null;
  painWarn: boolean;
  energyAvg: number | null;
  energyWarn: boolean;
  notes: string[];
}

/**
 * Тренд по чек-инам (ожидает порядок новейшие→старые, но сортирует сам).
 * `targetWeightKg` — потолок категории: ниже цели темп оценивается на недобор.
 */
export function armCheckinTrend(entries: ArmWeeklyCheckin[], opts?: { targetWeightKg?: number }): ArmCheckinTrend {
  const list = (entries || [])
    .filter(isCheckin)
    .map(cleanEntry)
    .filter((c): c is ArmWeeklyCheckin => !!c)
    .sort((a, b) => (a.dateIso < b.dateIso ? -1 : 1));
  const notes: string[] = [];
  const out: ArmCheckinTrend = {
    weeks: list.length,
    weightDeltaKg: null,
    weeklyRatePct: null,
    rateStatus: 'no_data',
    painAvgLast2: null,
    painWarn: false,
    energyAvg: null,
    energyWarn: false,
    notes,
  };
  if (list.length === 0) {
    notes.push('Чек-инов нет — сохраните первую неделю.');
    return out;
  }

  // После cleanEntry отсутствующие поля не превращаются в 0: фильтр по типу, а не Number(field).
  const weighted = list.filter(
    (c): c is ArmWeeklyCheckin & { weightKg: number } => typeof c.weightKg === 'number' && c.weightKg > 0,
  );
  if (weighted.length >= 2) {
    const first = weighted[0];
    const last = weighted[weighted.length - 1];
    const spanWeeks = Math.max(1, last.week - first.week);
    const delta = Math.round((last.weightKg - first.weightKg) * 10) / 10;
    const rate = Math.round((((delta / first.weightKg) * 100) / spanWeeks) * 100) / 100;
    out.weightDeltaKg = delta;
    out.weeklyRatePct = rate;
    const hasTarget = opts?.targetWeightKg != null && Number(opts.targetWeightKg) > 0;
    if (hasTarget && last.weightKg > Number(opts.targetWeightKg)) {
      if (Math.abs(rate) < 0.1) {
        out.rateStatus = 'too_slow';
        notes.push(`Вес стоит (${last.weightKg} кг при цели ${opts!.targetWeightKg}): −0.1…−0.7%/нед для сгонки.`);
      } else if (rate > 0) {
        out.rateStatus = 'too_fast';
        notes.push(`Вес растёт (${delta > 0 ? '+' : ''}${delta} кг): до старта нужен дефицит, не профицит.`);
      } else if (rate < -0.75) {
        out.rateStatus = 'too_fast';
        notes.push(`Темп −${rate}%/нед быстрее 0.75% — риск силы и сухожилий, добавьте ккал.`);
      } else {
        out.rateStatus = 'on_track';
        notes.push(`Сгонка ${rate}%/нед — в целевом коридоре.`);
      }
    } else {
      if (Math.abs(rate) > 0.9) {
        out.rateStatus = 'too_fast';
        notes.push(`Вес меняется ${rate}%/нед — быстрее 0.9%/нед, проверьте питание/воду.`);
      } else {
        out.rateStatus = 'on_track';
        notes.push(`Вес ${delta > 0 ? '+' : ''}${delta} кг за ${spanWeeks} нед — ровный тренд.`);
      }
    }
  }

  const pains = list.filter(
    (c): c is ArmWeeklyCheckin & { elbowPain010: number } => typeof c.elbowPain010 === 'number',
  );
  if (pains.length) {
    const lastTwo = pains.slice(-2);
    out.painAvgLast2 = Math.round((lastTwo.reduce((a, c) => a + c.elbowPain010, 0) / lastTwo.length) * 10) / 10;
    // Боль ≥4 должна подтвердиться двумя РАЗНЫМИ неделями (поле week): один чек-ин
    // с болью 8 — это ещё не «две недели», иначе ложная разгрузка (было: slice(-2) из одного).
    const highWeeks = new Set(lastTwo.filter((c) => c.elbowPain010 >= 4).map((c) => Number(c.week)));
    out.painWarn = highWeeks.size >= 2;
    notes.push(
      out.painWarn
        ? `⛔ Боль локтя ${out.painAvgLast2}/10 две недели — разгрузка и контроль (PMM).`
        : highWeeks.size === 1
          ? `Боль локтя ${out.painAvgLast2}/10 — одна неделя ≥4, для сигнала разгрузки нужна вторая.`
          : `Боль локтя ${out.painAvgLast2}/10 — контроль в норме.`,
    );
  }
  const energies = list.filter((c): c is ArmWeeklyCheckin & { energy010: number } => typeof c.energy010 === 'number');
  if (energies.length) {
    out.energyAvg = Math.round((energies.reduce((a, c) => a + c.energy010, 0) / energies.length) * 10) / 10;
    out.energyWarn = out.energyAvg <= 4;
    if (out.energyWarn) notes.push(`Энергия ${out.energyAvg}/10 — проверьте сон/ккал, объём под контроль.`);
  }
  return out;
}
