/**
 * evening-sleep.engine.ts — вечерний приём vs сон (доп. функция 8).
 *
 * Оценивает «вечерний» приём (перед сном) по снотворным нутриентам:
 * - триптофан (из амино-профиля) — предшественник серотонина/мелатонина;
 * - магний (микро) — расслабление ЦНС/мышц.
 * Пороги (консервативные): триптофан ≥ 250 мг, магний ≥ 200 мг в вечернем приёме.
 */
import { FOOD_DB } from '../core/nutrition-database';
import { isIsoDate, localIsoDate } from '../core/local-date';
import { getMicro } from '../core/nutrition-micros';

export const TRYPTOPHAN_TARGET_MG = 250;
export const MAGNESIUM_TARGET_MG = 200;

export interface EveningSleepResult {
  tryptophanMg: number;
  magnesiumMg: number;
  status: 'good' | 'partial' | 'low';
  recommendation: string;
}

export function analyzeEveningSleep(products: { foodId: string; weightGrams: number }[]): EveningSleepResult {
  let tryptophan = 0;
  let magnesium = 0;
  for (const p of products || []) {
    if (!(p.weightGrams > 0)) continue;
    const f = FOOD_DB.find((x) => x.id === p.foodId);
    if (!f) continue;
    const w = p.weightGrams / 100;
    tryptophan += (f.amino_acid_profile_100g?.tryptophan_mg ?? 0) * w;
    magnesium += getMicro(f, 'Mg') * w;
  }
  tryptophan = Math.round(tryptophan);
  magnesium = Math.round(magnesium);

  const good = tryptophan >= TRYPTOPHAN_TARGET_MG && magnesium >= MAGNESIUM_TARGET_MG;
  const partial = tryptophan >= TRYPTOPHAN_TARGET_MG || magnesium >= MAGNESIUM_TARGET_MG;
  const status: EveningSleepResult['status'] = good ? 'good' : partial ? 'partial' : 'low';

  const recommendation = good
    ? 'Вечерний приём хорошо поддерживает сон (триптофан + магний).'
    : partial
      ? `Частичная поддержка сна (триптофан ${tryptophan} мг / магний ${magnesium} мг) — добавьте недостающий компонент.`
      : `Низкая поддержка сна (триптофан ${tryptophan} мг, магний ${magnesium} мг). Добавьте индейку/творог (триптофан), орехи/шпинат (магний).`;

  return { tryptophanMg: tryptophan, magnesiumMg: magnesium, status, recommendation };
}

/* ── Умное окно пробуждения (D-14 / somn) ─────────────────────────────────
 *
 * Эвристика по «циклам сна» ~90 мин: будильник ставится на 30-мин окно перед
 * целью, а внутри окна выбирается ближайшая к цели граница цикла от засыпания.
 * Это НЕ медицинская рекомендация и не диагноз: индивидуальная длина цикла
 * варьирует, а окно лишь снижает шанс проснуться в глубокой стадии сна.
 */
export const SLEEP_CYCLE_MIN = 90;
export const WAKE_WINDOW_MIN = 30;
export const SMART_WAKE_NOTE = 'Эвристика по 90-мин циклам сна — не медицинская рекомендация и не диагноз.';

export interface SmartWakeWindow {
  /** Начало окна, минуты от полуночи (0..1439). */
  startMin: number;
  /** Конец окна = цель подъёма, минуты от полуночи (0..1439). */
  endMin: number;
}

export interface SmartWakeOptions {
  /** Длина цикла, мин (по умолчанию 90). Допустимо 30..240. */
  cycleMin?: number;
  /** Ширина окна до цели, мин (по умолчанию 30). Допустимо 0..240. */
  windowMin?: number;
}

export interface WakeTimePick {
  /** Рекомендованное время подъёма, минуты от полуночи (0..1439), не позже цели. */
  wakeMin: number;
  /** true — попали в границу цикла; false — границы в окне нет, будим ровно в цель. */
  cycleBoundary: boolean;
  /** Полных циклов от засыпания до выбранного пробуждения (0, если меньше цикла). */
  cycles: number;
  window: SmartWakeWindow;
  /** Минут сна от засыпания до выбранного пробуждения. */
  totalSleepMin: number;
  note: string;
}

const wrapMinuteOfDay = (min: number): number => ((Math.round(min) % 1440) + 1440) % 1440;

function sanitizeWindowMin(raw: number | undefined): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 && raw <= 240) return Math.round(raw);
  return WAKE_WINDOW_MIN;
}

function sanitizeCycleMin(raw: number | undefined): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 30 && raw <= 240) return Math.round(raw);
  return SLEEP_CYCLE_MIN;
}

/** Минуты от полуночи → «ЧЧ:ММ» (0..1439; переполнение сворачивается по суткам). */
export function formatClockHHMM(minutes: number): string {
  const m = wrapMinuteOfDay(Number.isFinite(minutes) ? minutes : 0);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Окно пробуждения [цель − windowMin, цель] (по умолчанию 30 мин до цели). */
export function smartWakeWindow(targetWakeMinutes: number, opts?: SmartWakeOptions): SmartWakeWindow | null {
  if (!Number.isFinite(targetWakeMinutes)) return null;
  const endMin = wrapMinuteOfDay(targetWakeMinutes);
  const windowMin = sanitizeWindowMin(opts?.windowMin);
  return { startMin: wrapMinuteOfDay(endMin - windowMin), endMin };
}

/**
 * Ближайшая к цели граница цикла `cycleMin` от засыпания внутри окна пробуждения.
 * Граница не позже цели; если в окне границ нет — будим ровно в цель (`cycleBoundary: false`).
 */
export function pickWakeTime(
  sleepOnsetMin: number,
  targetWakeMin: number,
  opts?: SmartWakeOptions,
): WakeTimePick | null {
  if (!Number.isFinite(sleepOnsetMin) || !Number.isFinite(targetWakeMin)) return null;
  const window = smartWakeWindow(targetWakeMin, opts);
  if (!window) return null;
  const cycleMin = sanitizeCycleMin(opts?.cycleMin);
  const windowMin = sanitizeWindowMin(opts?.windowMin);
  const onset = wrapMinuteOfDay(sleepOnsetMin);
  const target = window.endMin;
  const totalSleep = wrapMinuteOfDay(target - onset);
  if (totalSleep <= 0) return null;

  let chosenWake: number | null = null;
  let chosenCycles = 0;
  const fullCycles = Math.floor(totalSleep / cycleMin);
  for (let k = fullCycles; k >= 1; k -= 1) {
    const sleepMin = k * cycleMin;
    if (totalSleep - sleepMin <= windowMin) {
      chosenWake = wrapMinuteOfDay(onset + sleepMin);
      chosenCycles = k;
      break;
    }
  }

  if (chosenWake !== null) {
    return {
      wakeMin: chosenWake,
      cycleBoundary: true,
      cycles: chosenCycles,
      window,
      totalSleepMin: chosenCycles * cycleMin,
      note: `${SMART_WAKE_NOTE} Ближайшая к цели граница цикла ${cycleMin} мин — циклов: ${chosenCycles}.`,
    };
  }
  return {
    wakeMin: target,
    cycleBoundary: false,
    cycles: fullCycles,
    window,
    totalSleepMin: totalSleep,
    note: `${SMART_WAKE_NOTE} Граница цикла ${cycleMin} мин в окно не попадает — подъём ровно в цель, не позже.`,
  };
}

/* ── Минуты стадий сна (D-14 / Health Connect → SRI) ─────────────────────
 *
 * Чистый разбор сегментов стадий: принимает «плоские» сегменты { start, end, stage }
 * или сонные сессии Health Connect ({ startTime, endTime, stages: [...] }).
 * Стадии нормализуются к словарю SRI (`wake | light | deep | rem`): awake/out_of_bed → wake,
 * core/sleeping/N1/N2 → light, SWS/N3 → deep. Числовые коды Health Connect SleepStage:
 * 1 awake, 2 sleeping, 3 out_of_bed, 4 light, 5 deep, 6 rem (0 unknown — пропуск).
 * Ночь без явной даты группируется по разрыву > 4 ч; дата = локальная дата окончания
 * последнего сегмента (утро пробуждения). totalMin = сон без бодрствования (rem+deep+light).
 * minuteTimeline — по минуте на слот (00:00 = 0); пригоден для SRI 12:00–12:00:
 * слот SRI = (minuteOfDay − 720 + 1440) % 1440.
 */
export type SleepStageKind = 'wake' | 'light' | 'deep' | 'rem';

export interface SleepStageSegmentInput {
  start: string | number | Date;
  end: string | number | Date;
  stage: string | number;
  /** Явная дата ночи YYYY-MM-DD (иначе вычисляется по концу ночи). */
  date?: string;
}

export interface SleepStageSessionInput {
  startTime?: string | number | Date;
  endTime?: string | number | Date;
  date?: string;
  stages?: readonly SleepStageSegmentInput[];
}

export type SleepStageRecordInput = SleepStageSegmentInput | SleepStageSessionInput;

export interface SleepStageMinute {
  /** Минута от полуночи 0..1439 (локальное время). */
  minuteOfDay: number;
  stage: SleepStageKind;
}

export interface SleepStageDay {
  date: string;
  remMin: number;
  deepMin: number;
  lightMin: number;
  awakeMin: number;
  /** Сон без бодрствования: rem + deep + light. */
  totalMin: number;
  /** Минутная шкала ночи по возрастанию времени (может переходить через полночь). */
  minuteTimeline?: SleepStageMinute[];
}

export interface ExtractSleepStagesOptions {
  /** Разрыв между сегментами, после которого начинается новая ночь, мин (по умолчанию 240). */
  nightGapMin?: number;
  /** Включать минутную шкалу (по умолчанию true). */
  includeTimeline?: boolean;
}

const STAGE_NUMERIC: Record<string, SleepStageKind> = {
  '1': 'wake',
  '2': 'light',
  '3': 'wake',
  '4': 'light',
  '5': 'deep',
  '6': 'rem',
};

function normalizeStageKind(raw: unknown): SleepStageKind | null {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return null;
    return STAGE_NUMERIC[String(Math.trunc(raw))] ?? null;
  }
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) return STAGE_NUMERIC[String(Number(trimmed))] ?? null;
  const compact = trimmed.replace(/[^a-zа-яё0-9]+/gi, ' ').trim();
  if (/^rem\b|rapid eye movement|быстр/.test(compact)) return 'rem';
  if (/\bdeep\b|\bsws\b|slow wave|\bn3\b|глубок/.test(compact)) return 'deep';
  if (/\blight\b|\bcore\b|\bn1\b|\bn2\b|sleeping|\bsleep\b|лёгк|легк/.test(compact)) return 'light';
  if (/\bawake\b|\bwake\b|wakefulness|out of bed|бодрств/.test(compact)) return 'wake';
  return null;
}

function toEpochMs(raw: unknown): number | null {
  if (raw instanceof Date) {
    const t = raw.getTime();
    return Number.isFinite(t) ? t : null;
  }
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (typeof raw === 'string') {
    const s = raw.trim();
    if (!s) return null;
    if (/^\d{10,16}$/.test(s)) {
      const n = Number(s);
      return Number.isFinite(n) ? n : null;
    }
    const t = Date.parse(s);
    return Number.isFinite(t) ? t : null;
  }
  return null;
}

interface NormalizedStageSegment {
  startMs: number;
  endMs: number;
  stage: SleepStageKind;
  explicitDate: string | null;
}

const roundMin = (ms: number): number => Math.round((ms / 60000) * 10) / 10;

/**
 * Минуты стадий сна по датам (ночам) из сегментов/сессий Health Connect или Whoop-производных.
 * Невалидные сегменты (конец ≤ начала, неизвестная стадия, NaN) пропускаются без выдумок;
 * нет валидных сегментов — пустой массив.
 */
export function extractSleepStageMinutes(
  records: readonly SleepStageRecordInput[] | null | undefined,
  opts?: ExtractSleepStagesOptions,
): SleepStageDay[] {
  const list = Array.isArray(records) ? records : [];
  const normalized: NormalizedStageSegment[] = [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const rec = raw as Partial<SleepStageSessionInput> & Partial<SleepStageSegmentInput>;
    const explicitDate = typeof rec.date === 'string' && isIsoDate(rec.date) ? rec.date : null;
    if (Array.isArray(rec.stages)) {
      const sessionEnd = toEpochMs(rec.endTime);
      const sessionDate = explicitDate ?? (sessionEnd !== null ? localIsoDate(new Date(sessionEnd)) : null);
      for (const st of rec.stages) {
        if (!st || typeof st !== 'object') continue;
        const startMs = toEpochMs(st.start);
        const endMs = toEpochMs(st.end);
        const stage = normalizeStageKind(st.stage);
        if (startMs === null || endMs === null || endMs <= startMs || stage === null) continue;
        if (endMs - startMs > 24 * 3600 * 1000) continue;
        normalized.push({ startMs, endMs, stage, explicitDate: sessionDate });
      }
      continue;
    }
    const startMs = toEpochMs(rec.start);
    const endMs = toEpochMs(rec.end);
    const stage = normalizeStageKind(rec.stage);
    if (startMs === null || endMs === null || endMs <= startMs || stage === null) continue;
    if (endMs - startMs > 24 * 3600 * 1000) continue;
    normalized.push({ startMs, endMs, stage, explicitDate });
  }
  if (normalized.length === 0) return [];

  const byDate = new Map<string, NormalizedStageSegment[]>();
  const pushSegments = (date: string, segments: NormalizedStageSegment[]): void => {
    const current = byDate.get(date);
    if (current) current.push(...segments);
    else byDate.set(date, [...segments]);
  };

  for (const seg of normalized) {
    if (seg.explicitDate) pushSegments(seg.explicitDate, [seg]);
  }
  const undated = normalized.filter((s) => !s.explicitDate).sort((a, b) => a.startMs - b.startMs);
  const rawGap = opts?.nightGapMin;
  const nightGapMs = (typeof rawGap === 'number' && Number.isFinite(rawGap) && rawGap > 0 ? rawGap : 240) * 60000;
  let group: NormalizedStageSegment[] = [];
  let prevEnd = 0;
  const flushGroup = (): void => {
    if (group.length === 0) return;
    const maxEnd = group.reduce((m, s) => (s.endMs > m ? s.endMs : m), group[0].endMs);
    pushSegments(localIsoDate(new Date(maxEnd)), group);
    group = [];
  };
  for (const seg of undated) {
    if (group.length > 0 && seg.startMs - prevEnd > nightGapMs) flushGroup();
    if (group.length === 0) prevEnd = seg.endMs;
    else prevEnd = Math.max(prevEnd, seg.endMs);
    group.push(seg);
  }
  flushGroup();

  const timelineEnabled = opts?.includeTimeline !== false;
  const days: SleepStageDay[] = [];
  for (const [date, segments] of byDate) {
    segments.sort((a, b) => a.startMs - b.startMs);
    const msByStage: Record<SleepStageKind, number> = { wake: 0, light: 0, deep: 0, rem: 0 };
    const minuteMap = new Map<number, { stage: SleepStageKind; overlap: number }>();
    for (const seg of segments) {
      msByStage[seg.stage] += seg.endMs - seg.startMs;
      if (!timelineEnabled) continue;
      const firstMinute = Math.floor(seg.startMs / 60000);
      const lastMinute = Math.floor((seg.endMs - 1) / 60000);
      for (let m = firstMinute; m <= lastMinute; m += 1) {
        const slotStart = m * 60000;
        const overlap = Math.min(seg.endMs, slotStart + 60000) - Math.max(seg.startMs, slotStart);
        if (overlap <= 0) continue;
        const prev = minuteMap.get(m);
        if (!prev || overlap > prev.overlap) minuteMap.set(m, { stage: seg.stage, overlap });
      }
    }
    const inside = msByStage.light + msByStage.deep + msByStage.rem;
    const day: SleepStageDay = {
      date,
      remMin: roundMin(msByStage.rem),
      deepMin: roundMin(msByStage.deep),
      lightMin: roundMin(msByStage.light),
      awakeMin: roundMin(msByStage.wake),
      totalMin: roundMin(inside),
    };
    if (timelineEnabled && minuteMap.size > 0) {
      day.minuteTimeline = [...minuteMap.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([minute, value]) => {
          const d = new Date(minute * 60000);
          return { minuteOfDay: d.getHours() * 60 + d.getMinutes(), stage: value.stage };
        });
    }
    days.push(day);
  }
  return days.sort((a, b) => a.date.localeCompare(b.date));
}

/** Синоним `extractSleepStageMinutes` для интеграции SRI (D-06). */
export const sleepStageMinutesFromRecords = extractSleepStageMinutes;
