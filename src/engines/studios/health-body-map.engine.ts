/**
 * health-body-map.engine.ts — B1 «Полная 2D-карта тела» студии «Здоровье» (HS-1).
 *
 * ~95 зон со сторонами (спереди/сзади): голова, лицо, шея, грудь, живот, спина,
 * таз, плечо, бицепс/трицепс, предплечье, кисть, пальцы, бедро, колено, голень,
 * стопа, пальцы ног и др. Старые 9 зон дневника (`PAIN_ZONE_LIST`: knees, hips,
 * elbows, wrists, shoulders, ankles, neck, upper_back, lower_back) — алиасы:
 * миграция 9→полные раскладывает парные зоны на левую/правую без потери значения
 * (`expandZoneRecord`/`normalizeZonesToDetail`), сами старые ключи не удаляются.
 *
 * Сторона `l` — анатомическая левая: на виде спереди она справа от центра (x>0),
 * на виде сзади — слева (x<0). Координаты — локальные (dx от центра фигуры, y)
 * в системе viewBox 360×420 (`StudioHealthBodyMap2D`).
 */
import { localIsoDate, shiftIsoDate } from '../../core/local-date';

export type BodyZoneView = 'front' | 'back';
export type BodyZoneGroup = 'head' | 'neck' | 'torso' | 'back' | 'arm' | 'hand' | 'leg' | 'foot';
export type BodyZoneSide = 'l' | 'r' | 'c';

export interface BodyZoneDef {
  id: string;
  label: string;
  view: BodyZoneView;
  group: BodyZoneGroup;
  side: BodyZoneSide;
  /** Горизонтальное смещение от центра фигуры (px viewBox). */
  dx: number;
  /** Вертикальная координата (px viewBox, 0..420). */
  y: number;
}

function z(
  id: string,
  label: string,
  view: BodyZoneView,
  group: BodyZoneGroup,
  side: BodyZoneSide,
  dx: number,
  y: number,
): BodyZoneDef {
  return { id, label, view, group, side, dx, y };
}

/**
 * Каталог зон (95): 52 спереди + 43 сзади. Пары l/r — с анатомической стороной.
 * `neck`, `upper_back`, `lower_back` сохраняют старые id (миграция без потерь).
 */
export const BODY_ZONE_LIST: BodyZoneDef[] = [
  // ── Спереди: голова/шея ──
  z('head', 'Голова (лоб)', 'front', 'head', 'c', 0, 26),
  z('face_l', 'Лицо/щека слева', 'front', 'head', 'l', 9, 46),
  z('face_r', 'Лицо/щека справа', 'front', 'head', 'r', -9, 46),
  z('jaw', 'Челюсть', 'front', 'head', 'c', 0, 58),
  z('neck', 'Шея', 'front', 'neck', 'c', 0, 70),
  // ── Спереди: торс ──
  z('collarbone_l', 'Ключица слева', 'front', 'torso', 'l', 12, 88),
  z('collarbone_r', 'Ключица справа', 'front', 'torso', 'r', -12, 88),
  z('shoulder_l', 'Плечо слева', 'front', 'arm', 'l', 27, 94),
  z('shoulder_r', 'Плечо справа', 'front', 'arm', 'r', -27, 94),
  z('axilla_l', 'Подмышка слева', 'front', 'torso', 'l', 23, 108),
  z('axilla_r', 'Подмышка справа', 'front', 'torso', 'r', -23, 108),
  z('chest_l', 'Грудь слева', 'front', 'torso', 'l', 11, 112),
  z('chest_r', 'Грудь справа', 'front', 'torso', 'r', -11, 112),
  z('sternum', 'Грудина', 'front', 'torso', 'c', 0, 114),
  z('chest_side_l', 'Бок груди слева', 'front', 'torso', 'l', 21, 126),
  z('chest_side_r', 'Бок груди справа', 'front', 'torso', 'r', -21, 126),
  z('upper_abdomen', 'Верх живота', 'front', 'torso', 'c', 0, 142),
  z('navel', 'Пупок', 'front', 'torso', 'c', 0, 160),
  z('flank_l', 'Бок слева', 'front', 'torso', 'l', 18, 162),
  z('flank_r', 'Бок справа', 'front', 'torso', 'r', -18, 162),
  z('lower_abdomen', 'Низ живота', 'front', 'torso', 'c', 0, 182),
  z('pelvis', 'Таз', 'front', 'torso', 'c', 0, 198),
  z('groin_l', 'Пах слева', 'front', 'torso', 'l', 8, 208),
  z('groin_r', 'Пах справа', 'front', 'torso', 'r', -8, 208),
  z('hip_l', 'ТБС слева', 'front', 'leg', 'l', 18, 210),
  z('hip_r', 'ТБС справа', 'front', 'leg', 'r', -18, 210),
  // ── Спереди: руки ──
  z('biceps_l', 'Бицепс слева', 'front', 'arm', 'l', 44, 124),
  z('biceps_r', 'Бицепс справа', 'front', 'arm', 'r', -44, 124),
  z('elbow_l', 'Локоть слева', 'front', 'arm', 'l', 46, 152),
  z('elbow_r', 'Локоть справа', 'front', 'arm', 'r', -46, 152),
  z('forearm_l', 'Предплечье слева', 'front', 'arm', 'l', 47, 176),
  z('forearm_r', 'Предплечье справа', 'front', 'arm', 'r', -47, 176),
  z('wrist_l', 'Запястье слева', 'front', 'hand', 'l', 49, 204),
  z('wrist_r', 'Запястье справа', 'front', 'hand', 'r', -49, 204),
  z('hand_l', 'Кисть слева', 'front', 'hand', 'l', 50, 220),
  z('hand_r', 'Кисть справа', 'front', 'hand', 'r', -50, 220),
  z('fingers_l', 'Пальцы кисти слева', 'front', 'hand', 'l', 50, 238),
  z('fingers_r', 'Пальцы кисти справа', 'front', 'hand', 'r', -50, 238),
  // ── Спереди: ноги ──
  z('thigh_l', 'Бедро спереди слева', 'front', 'leg', 'l', 10, 246),
  z('thigh_r', 'Бедро спереди справа', 'front', 'leg', 'r', -10, 246),
  z('knee_l', 'Колено слева', 'front', 'leg', 'l', 10, 300),
  z('knee_r', 'Колено справа', 'front', 'leg', 'r', -10, 300),
  z('shin_l', 'Голень спереди слева', 'front', 'leg', 'l', 10, 340),
  z('shin_r', 'Голень спереди справа', 'front', 'leg', 'r', -10, 340),
  z('ankle_l', 'Голеностоп слева', 'front', 'foot', 'l', 10, 380),
  z('ankle_r', 'Голеностоп справа', 'front', 'foot', 'r', -10, 380),
  z('foot_l', 'Стопа слева', 'front', 'foot', 'l', 12, 394),
  z('foot_r', 'Стопа справа', 'front', 'foot', 'r', -12, 394),
  z('toes_l', 'Пальцы ног слева', 'front', 'foot', 'l', 13, 404),
  z('toes_r', 'Пальцы ног справа', 'front', 'foot', 'r', -13, 404),

  // ── Сзади ──
  z('neck_back', 'Задняя шея', 'back', 'neck', 'c', 0, 70),
  z('trapezius_l', 'Трапеция слева', 'back', 'back', 'l', -14, 88),
  z('trapezius_r', 'Трапеция справа', 'back', 'back', 'r', 14, 88),
  z('scapula_l', 'Лопатка слева', 'back', 'back', 'l', -15, 108),
  z('scapula_r', 'Лопатка справа', 'back', 'back', 'r', 15, 108),
  z('upper_back', 'Грудной отдел', 'back', 'back', 'c', 0, 118),
  z('rib_back_l', 'Рёбра сзади слева', 'back', 'back', 'l', -19, 128),
  z('rib_back_r', 'Рёбра сзади справа', 'back', 'back', 'r', 19, 128),
  z('paraspinal_l', 'Паравертебральные слева', 'back', 'back', 'l', -8, 136),
  z('paraspinal_r', 'Паравертебральные справа', 'back', 'back', 'r', 8, 136),
  z('mid_back', 'Середина спины', 'back', 'back', 'c', 0, 150),
  z('lower_back', 'Поясница', 'back', 'back', 'c', 0, 178),
  z('sacrum', 'Крестец', 'back', 'back', 'c', 0, 198),
  z('glute_l', 'Ягодица слева', 'back', 'leg', 'l', -12, 210),
  z('glute_r', 'Ягодица справа', 'back', 'leg', 'r', 12, 210),
  z('hip_back_l', 'ТБС сзади слева', 'back', 'leg', 'l', -19, 210),
  z('hip_back_r', 'ТБС сзади справа', 'back', 'leg', 'r', 19, 210),
  z('triceps_l', 'Трицепс слева', 'back', 'arm', 'l', -46, 124),
  z('triceps_r', 'Трицепс справа', 'back', 'arm', 'r', 46, 124),
  z('elbow_back_l', 'Локоть сзади слева', 'back', 'arm', 'l', -46, 152),
  z('elbow_back_r', 'Локоть сзади справа', 'back', 'arm', 'r', 46, 152),
  z('forearm_back_l', 'Предплечье сзади слева', 'back', 'arm', 'l', -47, 176),
  z('forearm_back_r', 'Предплечье сзади справа', 'back', 'arm', 'r', 47, 176),
  z('wrist_back_l', 'Запястье сзади слева', 'back', 'hand', 'l', -49, 204),
  z('wrist_back_r', 'Запястье сзади справа', 'back', 'hand', 'r', 49, 204),
  z('hand_back_l', 'Кисть сзади слева', 'back', 'hand', 'l', -50, 220),
  z('hand_back_r', 'Кисть сзади справа', 'back', 'hand', 'r', 50, 220),
  z('thigh_back_l', 'Заднее бедро слева', 'back', 'leg', 'l', -11, 250),
  z('thigh_back_r', 'Заднее бедро справа', 'back', 'leg', 'r', 11, 250),
  z('hamstring_l', 'Бицепс бедра слева', 'back', 'leg', 'l', -9, 270),
  z('hamstring_r', 'Бицепс бедра справа', 'back', 'leg', 'r', 9, 270),
  z('knee_back_l', 'Подколенная ямка слева', 'back', 'leg', 'l', -10, 300),
  z('knee_back_r', 'Подколенная ямка справа', 'back', 'leg', 'r', 10, 300),
  z('calf_l', 'Икра слева', 'back', 'leg', 'l', -10, 340),
  z('calf_r', 'Икра справа', 'back', 'leg', 'r', 10, 340),
  z('achilles_l', 'Ахилл слева', 'back', 'foot', 'l', -10, 370),
  z('achilles_r', 'Ахилл справа', 'back', 'foot', 'r', 10, 370),
  z('ankle_back_l', 'Голеностоп сзади слева', 'back', 'foot', 'l', -10, 382),
  z('ankle_back_r', 'Голеностоп сзади справа', 'back', 'foot', 'r', 10, 382),
  z('heel_l', 'Пятка слева', 'back', 'foot', 'l', -11, 394),
  z('heel_r', 'Пятка справа', 'back', 'foot', 'r', 11, 394),
  z('sole_l', 'Подошва слева', 'back', 'foot', 'l', -12, 403),
  z('sole_r', 'Подошва справа', 'back', 'foot', 'r', 12, 403),
];

export const BODY_ZONE_BY_ID: Record<string, BodyZoneDef> = Object.fromEntries(
  BODY_ZONE_LIST.map((zone) => [zone.id, zone]),
);

/**
 * Старые 9 зон дневника (`PAIN_ZONE_LIST`) → детальные зоны карты.
 * `neck`/`upper_back`/`lower_back` совпадают по id (значение остаётся тем же).
 */
export const BODY_LEGACY_ALIASES: Record<string, string[]> = {
  neck: ['neck'],
  shoulders: ['shoulder_l', 'shoulder_r'],
  elbows: ['elbow_l', 'elbow_r'],
  wrists: ['wrist_l', 'wrist_r'],
  upper_back: ['upper_back'],
  lower_back: ['lower_back'],
  hips: ['hip_l', 'hip_r'],
  knees: ['knee_l', 'knee_r'],
  ankles: ['ankle_l', 'ankle_r'],
};

/** Ключ записи дневника → детальные id карты (неизвестный ключ отбрасывается). */
export function expandZoneKey(key: string): string[] {
  const k = String(key || '').trim();
  if (!k) return [];
  if (BODY_ZONE_BY_ID[k]) return [k];
  return BODY_LEGACY_ALIASES[k] || [];
}

export interface ExpandedZoneValue {
  zoneId: string;
  value: number;
  /** Исходный ключ записи (детальный id или легаси-алиас). */
  from: string;
}

/** Раскладывает запись зон (сила 0–10) на детальные зоны карты. */
export function expandZoneRecord(zones: Record<string, number> | null | undefined): ExpandedZoneValue[] {
  const out: ExpandedZoneValue[] = [];
  for (const [key, raw] of Object.entries(zones || {})) {
    const value = Number(raw);
    if (!Number.isFinite(value)) continue;
    for (const zoneId of expandZoneKey(key)) {
      out.push({ zoneId, value, from: key });
    }
  }
  return out;
}

/**
 * Нормализация записи зон к детальным id (миграция 9→полные без потерь):
 * при коллизии детального и легаси-значения на одну зону берётся максимум.
 */
export function normalizeZonesToDetail(zones: Record<string, number> | null | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of expandZoneRecord(zones)) {
    const prev = out[item.zoneId];
    out[item.zoneId] = prev == null ? item.value : Math.max(prev, item.value);
  }
  return out;
}

export interface BodyZoneStat {
  id: string;
  label: string;
  view: BodyZoneView;
  side: BodyZoneSide;
  group: BodyZoneGroup;
  /** Средняя сила боли за окно (0–10), 0 — не отмечено. */
  avg: number;
  /** Пик за окно. */
  max: number;
  /** Число дней с записью зоны. */
  days: number;
  /** Средняя за предыдущее окно той же длины. */
  prevAvg: number;
  trend: 'up' | 'down' | 'same';
}

export interface BodyZoneEntryLike {
  date?: string;
  pain?: { zones?: Record<string, number> } | null;
}

function inRange(iso: string, from: string, to: string): boolean {
  return iso >= from && iso <= to;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/**
 * Агрегация всех зон каталога за окно `days` (1 — «сейчас»/сегодня) и предыдущее
 * окно той же длины. Запись одного дня по зоне учитывается один раз (максимум
 * среди легаси/детального значения), поэтому миграция 9→полные не удваивает дни.
 */
export function computeBodyZoneStats(
  entries: BodyZoneEntryLike[] | null | undefined,
  days: number,
  now: Date = new Date(),
): BodyZoneStat[] {
  const span = Math.max(1, Math.floor(days));
  const today = localIsoDate(now);
  const curFrom = shiftIsoDate(today, -(span - 1));
  const prevTo = shiftIsoDate(curFrom, -1);
  const prevFrom = shiftIsoDate(prevTo, -(span - 1));

  const acc = new Map<string, { sum: number; n: number; max: number; prevSum: number; prevN: number }>();
  for (const zone of BODY_ZONE_LIST) acc.set(zone.id, { sum: 0, n: 0, max: 0, prevSum: 0, prevN: 0 });

  for (const e of entries || []) {
    const date = String(e?.date || '');
    if (!date || !e?.pain?.zones) continue;
    const isCur = inRange(date, curFrom, today);
    const isPrev = inRange(date, prevFrom, prevTo);
    if (!isCur && !isPrev) continue;
    const dayZones = normalizeZonesToDetail(e.pain.zones);
    for (const [zoneId, value] of Object.entries(dayZones)) {
      const a = acc.get(zoneId);
      if (!a) continue;
      if (isCur) {
        a.sum += value;
        a.n += 1;
        if (value > a.max) a.max = value;
      } else {
        a.prevSum += value;
        a.prevN += 1;
      }
    }
  }

  return BODY_ZONE_LIST.map((zone) => {
    const a = acc.get(zone.id)!;
    const avg = a.n > 0 ? a.sum / a.n : 0;
    const prevAvg = a.prevN > 0 ? a.prevSum / a.prevN : 0;
    const trend: BodyZoneStat['trend'] = avg > prevAvg + 0.3 ? 'up' : avg < prevAvg - 0.3 ? 'down' : 'same';
    return {
      id: zone.id,
      label: zone.label,
      view: zone.view,
      side: zone.side,
      group: zone.group,
      avg: round1(avg),
      max: round1(a.max),
      days: a.n,
      prevAvg: round1(prevAvg),
      trend,
    };
  });
}
