/**
 * sleep-stages-adapter.ts — адаптер сегментов стадий сна из `he_wearable_daily` /
 * `he_wearable_history_v1` (`sleepStages`) → `SriNight[]` для `computeSri` (SRI, Phillips 2017).
 *
 * Минутная раскладка не дублируется: сегменты прогоняются через существующий
 * `extractSleepStageMinutes` (`evening-sleep.engine.ts`), который группирует их по ночам
 * и строит `minuteTimeline`; адаптер лишь раскладывает минуты в слоты 12:00–12:00
 * (слот = (minuteOfDay − 720 + 1440) % 1440) длиной 1440.
 *
 * Берутся только ночи с полными минутными данными: непустая непрерывная минутная
 * шкала (каждая следующая минута = предыдущая + 1 по модулю суток, не длиннее 14 суток),
 * есть хотя бы одна минута сна (light/deep/rem). Ночи с разрывом/частичной разметкой,
 * без стадий или с битыми сегментами пропускаются — без выдуманных значений.
 * Каждая минута раскладывается в окно 12:00–12:00 по её календарной дате (сон после
 * полудня попадает в следующее окно). Записи старой схемы без `sleepStages` дают `[]`.
 */
import {
  WEARABLE_SLEEP_STAGES_MAX_NIGHTS,
  type WearableSleepStageSegment,
  type WearableTelemetryPayload,
} from '../../core/health-telemetry-bridge';
import { shiftIsoDate } from '../../core/local-date';
import { extractSleepStageMinutes, type SleepStageMinute } from '../evening-sleep.engine';
import { SRI_SLOT_MINUTES, type SleepStage, type SriNight } from './recovery-baseline.engine';

const NOON_MINUTE = 720;
const MAX_TIMELINE_MINUTES = WEARABLE_SLEEP_STAGES_MAX_NIGHTS * SRI_SLOT_MINUTES;
const VALID_STAGES: ReadonlySet<string> = new Set(['wake', 'light', 'deep', 'rem']);

function isSleepStage(raw: unknown): raw is SleepStage {
  return typeof raw === 'string' && VALID_STAGES.has(raw);
}

/**
 * Полная минутная шкала: непрерывная по минутам (без разрывов), не длиннее 14 суток
 * (смежные полные дни 12:00–12:00 могут слиться в одну шкалу и разложатся по окнам),
 * есть хотя бы одна минута сна (light/deep/rem), не только wake.
 */
function isCompleteMinuteTimeline(timeline: readonly SleepStageMinute[]): boolean {
  if (timeline.length === 0 || timeline.length > MAX_TIMELINE_MINUTES) return false;
  let sleepMinutes = 0;
  for (let i = 0; i < timeline.length; i += 1) {
    const minute = timeline[i];
    if (!Number.isInteger(minute.minuteOfDay) || minute.minuteOfDay < 0 || minute.minuteOfDay >= 1440) return false;
    if (!isSleepStage(minute.stage)) return false;
    if (i > 0 && (timeline[i - 1].minuteOfDay + 1) % 1440 !== minute.minuteOfDay) return false;
    if (minute.stage !== 'wake') sleepMinutes += 1;
  }
  return sleepMinutes > 0;
}

function collectSegments(
  entries: readonly WearableTelemetryPayload[] | WearableTelemetryPayload | null | undefined,
): WearableSleepStageSegment[] {
  const list: readonly WearableTelemetryPayload[] = Array.isArray(entries)
    ? entries
    : entries && typeof entries === 'object'
      ? [entries as WearableTelemetryPayload]
      : [];
  const seen = new Set<string>();
  const segments: WearableSleepStageSegment[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const stages = (entry as WearableTelemetryPayload).sleepStages;
    if (!Array.isArray(stages)) continue;
    for (const seg of stages) {
      if (!seg || typeof seg !== 'object') continue;
      const start = typeof seg.start === 'string' ? seg.start : '';
      const end = typeof seg.end === 'string' ? seg.end : '';
      if (!start || !end || !isSleepStage(seg.stage)) continue;
      const key = `${start}|${end}|${seg.stage}`;
      if (seen.has(key)) continue;
      seen.add(key);
      segments.push({ start, end, stage: seg.stage });
    }
  }
  return segments;
}

/**
 * Сегменты стадий сна из записей носимого → ночи `SriNight[]` с минутной шкалой
 * 12:00–12:00 (1440 слотов; вне размеченных минут — null) для `computeSri`.
 * Возвращает только полные ночи, по возрастанию даты; нет стадий/полных ночей → `[]`.
 */
export function sriNightsFromWearableDaily(
  entries: readonly WearableTelemetryPayload[] | WearableTelemetryPayload | null | undefined,
): SriNight[] {
  const segments = collectSegments(entries);
  if (segments.length === 0) return [];
  const days = extractSleepStageMinutes(segments);
  const byDate = new Map<string, Array<SleepStage | null>>();
  for (const day of days) {
    const timeline = day.minuteTimeline;
    if (!timeline || !isCompleteMinuteTimeline(timeline)) continue;
    // Последняя минута шкалы относится к календарной дате day.date (дата конца ночи);
    // идём назад и при переходе через полночь сдвигаем календарную дату на -1 день.
    let dayOffset = 0;
    let nextMinuteOfDay = -1;
    for (let i = timeline.length - 1; i >= 0; i -= 1) {
      const minute = timeline[i];
      if (i < timeline.length - 1 && minute.minuteOfDay > nextMinuteOfDay) dayOffset -= 1;
      nextMinuteOfDay = minute.minuteOfDay;
      const calendarDate = shiftIsoDate(day.date, dayOffset);
      // Окно 12:00–12:00: минуты с 12:00 и позже относятся к окну, кончающемуся на следующий день.
      const nightDate = minute.minuteOfDay >= NOON_MINUTE ? shiftIsoDate(calendarDate, 1) : calendarDate;
      let minutes = byDate.get(nightDate);
      if (!minutes) {
        minutes = new Array<SleepStage | null>(SRI_SLOT_MINUTES).fill(null);
        byDate.set(nightDate, minutes);
      }
      const slot = (((minute.minuteOfDay - NOON_MINUTE) % SRI_SLOT_MINUTES) + SRI_SLOT_MINUTES) % SRI_SLOT_MINUTES;
      minutes[slot] = minute.stage;
    }
  }
  return [...byDate.entries()]
    .filter(([, minutes]) => minutes.some((s) => s === 'light' || s === 'deep' || s === 'rem'))
    .map(([date, minutes]) => ({ date, minutes }))
    .sort((a, b) => a.date.localeCompare(b.date));
}
