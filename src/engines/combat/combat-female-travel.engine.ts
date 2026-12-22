/**
 * combat-female-travel.engine.ts — женские нормы + RED-S + travel-режим (P5 PRO).
 * Чистые функции; сборка решает rationale vs warnings vs errors.
 * Источники: BB-prep женская подготовка (RED-S floor 1400, жиры ≥0.8, железо/кальций,
 * лютеиновая задержка +0.5–1кг, темп 0.4%/нед), ISSN-16 (полы), hotel-прецедент ББ.
 */
import { cbEquipmentOf } from './combat-equipment';

/** Отельный пул — только свой вес/резинки (классы bodyweight/band из combat-equipment). */
function hotelEquipmentClassOk(id: string): boolean {
  const cls = cbEquipmentOf(id);
  return cls === 'bodyweight' || cls === 'band';
}

/** Дефолтный темп длительной сгонки (%/нед): Ж 0.4 (меньше жировой ткани, риск RED-S), М 0.5. */
export function femaleCutTempoDefault(sex: 'male' | 'female' | null | undefined): 0.4 | 0.5 {
  return sex === 'female' ? 0.4 : 0.5;
}

/** Женские примечания питания/цикла (только строки — цифр новых ноль, всё из weight-cut движка). */
export function femaleCombatNotes(input: {
  sex?: string | null;
  lutealPhase?: boolean;
  weightCutKg?: number | null;
  bodyweightKg?: number | null;
}): string[] {
  if (input.sex !== 'female') return [];
  const notes: string[] = [
    'Железо: красное мясо/печень/шпинат — дефицит типичен для женской сушки',
    'Кальций 1000–1200 мг — защита костей при низком % жира',
    'Жиры ≥0.8 г/кг (мин 40 г), пол 1400 ккал (RED-S) — ниже нельзя',
  ];
  if (input.lutealPhase) {
    notes.push('Лютеиновая фаза: задержка воды +0.5–1 кг — не паниковать, анализ по среднему за 7 дней');
  }
  if (typeof input.weightCutKg === 'number' && input.weightCutKg > 0) {
    notes.push('Темп сгонки 0.4%/нед (медленнее мужского 0.5%/нед — меньше жировой ткани, риск RED-S)');
  }
  return notes;
}

/** Отельный пул: только свой вес/резинки (bodyweight/band), без штанги/тренажёров. */
export const HOTEL_POOL: string[] = [
  'neck_isometric_front',
  'neck_isometric_back',
  'neck_isometric_side',
  'neck_band_rotation_isometric',
  'deadbug',
  'hollow_hold',
  'side_plank',
  'copenhagen_plank',
  'cossack_squat',
  'step_up',
];

/**
 * Hotel-фильтр пула: пересечение с HOTEL_POOL.
 * PRO-3: `exclude` — необязательный стоп-список (id упражнений, запрещённых
 * травмой/исключением/мобильностью). Раньше при пустом пересечении функция
 * возвращала жёсткий ['deadbug','side_plank'] — и deadbug прямо противоречит
 * травме спины, т.е. отельный план ВНЕЗАПНО получал запрещённое упражнение
 * (у всех остальных fallback-пулов билдера единый admitCombatExercise-гейт).
 */
export function travelPoolFilter(pool: string[], travelMode: string | null | undefined, exclude?: string[]): string[] {
  if (travelMode !== 'hotel') return pool;
  const banned = new Set((exclude || []).map((s) => s.toLowerCase()));
  const safe = (id: string) => !banned.has(id.toLowerCase());
  const out = pool.filter((id) => HOTEL_POOL.includes(id) && hotelEquipmentClassOk(id) && safe(id));
  if (out.length) return out;
  // fallback: те же «всегда доступные» свои-вес позиции, что и раньше, —
  // но вычеркнутые стоп-списком не возвращаются (дефицит доберёт билдер).
  const always = ['deadbug', 'side_plank'].filter((id) => hotelEquipmentClassOk(id) && safe(id));
  return always.length ? always : HOTEL_POOL.filter((id) => hotelEquipmentClassOk(id) && safe(id)).slice(0, 2);
}

/** Мультипликатор объёма в дороге: hotel ×0.9 (поддержание, без зала). */
export function travelVolumeMult(travelMode: string | null | undefined): number {
  return travelMode === 'hotel' ? 0.9 : 1;
}

/** Сдвиг тапера при перелёте: бой + дорога → +2–3 дня (строкой в rationale, без выдуманной математики). */
export function travelTaperNote(travelMode: string | null | undefined, hasFightDate: boolean): string | null {
  if (travelMode === 'hotel' && hasFightDate) {
    return 'Перелёт + бой: добавьте 2–3 дня к таперу (джетлаг/сон) — лёгкая аэробка по прилёту, тренировка по самочувствию';
  }
  if (travelMode === 'hotel') {
    return 'Отель: только свой вес — верх ограничен, режим поддержания (объём ×0.9)';
  }
  return null;
}
