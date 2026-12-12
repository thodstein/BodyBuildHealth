/**
 * health-telemetry-bridge.ts — Кросс-платформенный мост телеметрии восстановления
 * (Health Connect Android / Apple Health iOS в Capacitor + ручной/CSV-JSON импорт в Web/TG).
 *
 * Не использует статических импортов нативных npm-пакетов, чтобы Vite/Web/Windows-сборка
 * и Vitest оставались полностью независимыми от нативного SDK.
 */

import { isCapacitorNative } from './app-platform';
import { localIsoDate } from './local-date';

export const WEARABLE_DAILY_KEY = 'he_wearable_daily';
export const WEARABLE_HISTORY_KEY = 'he_wearable_history_v1';
export const WEARABLE_UPDATED_EVENT = 'he-wearable-updated';

export type WearableSource = 'manual' | 'health_connect' | 'apple_health' | 'garmin_import';

export interface WearableTelemetryPayload {
  morningHRV?: number;
  restingHR?: number;
  sleepHours?: number;
  steps?: number;
  date?: string;
  hrvBaseline?: number;
  source?: WearableSource;
  syncedAt?: string;
}

export interface HealthBridgeAvailability {
  native: boolean;
  available: boolean;
  platform: 'android' | 'ios' | 'web';
  pluginName: string | null;
  reason?: string;
}

const KNOWN_PLUGINS = ['HealthConnect', 'CapacitorHealthkit', 'Health', 'HealthPlugin'] as const;

function getCapacitorObject(): any {
  try {
    if (typeof window === 'undefined') return null;
    return (window as unknown as { Capacitor?: any }).Capacitor ?? null;
  } catch {
    return null;
  }
}

/** Определить доступность нативного Health-плагина в текущей среде. */
export function getHealthBridgeAvailability(): HealthBridgeAvailability {
  const native = isCapacitorNative();
  const cap = getCapacitorObject();
  const rawPlatform =
    typeof cap?.getPlatform === 'function' ? String(cap.getPlatform()) : String(cap?.platform || 'web');
  const platform: 'android' | 'ios' | 'web' =
    rawPlatform === 'android' ? 'android' : rawPlatform === 'ios' ? 'ios' : 'web';

  const plugins = cap?.Plugins as Record<string, any> | undefined;
  const hasIsPluginAvailable = typeof cap?.isPluginAvailable === 'function';
  if (native && (plugins || hasIsPluginAvailable)) {
    for (const name of KNOWN_PLUGINS) {
      if (plugins?.[name] || (hasIsPluginAvailable && cap.isPluginAvailable(name))) {
        return { native: true, available: true, platform, pluginName: name };
      }
    }
  }

  return {
    native,
    available: false,
    platform,
    pluginName: null,
    reason: native
      ? 'Нативный Health-плагин не подключён в этой сборке APK — используйте ручной ввод или CSV/JSON импорт.'
      : 'Веб/Telegram режим — синхронизация через импорт экспорта Garmin/Oura/Apple Health или ручной ввод.',
  };
}

/** Прочитать скользящую историю носимого устройства (до 30 дней). */
export function loadWearableHistory(): WearableTelemetryPayload[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(WEARABLE_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed.filter((x) => x && typeof x === 'object') as WearableTelemetryPayload[]) : [];
  } catch {
    return [];
  }
}

/** Вычислить персональный baseline утреннего HRV (мс) по истории (>= 2 замеров). */
export function computePersonalHrvBaseline(history: WearableTelemetryPayload[]): number | undefined {
  const vals = (Array.isArray(history) ? history : [])
    .map((h) => Number(h?.morningHRV))
    .filter((v) => Number.isFinite(v) && v >= 15 && v <= 220)
    .sort((a, b) => a - b);
  if (vals.length < 2) return undefined;
  // Усечённое среднее (отбрасываем крайние выбросы при N >= 5)
  const slice = vals.length >= 5 ? vals.slice(1, -1) : vals;
  const mean = slice.reduce((a, b) => a + b, 0) / slice.length;
  return Math.round(mean);
}

/** Сообщить UI-подписчикам об обновлении данных носимого устройства. */
export function notifyWearableUpdated(): void {
  try {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new Event(WEARABLE_UPDATED_EVENT));
  } catch {
    /* SSR/test noop */
  }
}

/** Сохранить дневные данные носимого устройства, обновить историю и baseline HRV. */
export function saveWearableDaily(
  data: WearableTelemetryPayload | null,
  opts?: { appendHistory?: boolean },
): WearableTelemetryPayload | null {
  try {
    if (typeof localStorage === 'undefined') return data;
    if (!data || Object.keys(data).length === 0) {
      localStorage.removeItem(WEARABLE_DAILY_KEY);
      notifyWearableUpdated();
      return null;
    }

    const iso = data.date || localIsoDate();
    let history = loadWearableHistory();
    if (opts?.appendHistory !== false) {
      const idx = history.findIndex((h) => h.date === iso);
      const entry: WearableTelemetryPayload = { ...data, date: iso };
      if (idx >= 0) history[idx] = { ...history[idx], ...entry };
      else history.push(entry);
      history = history
        .slice()
        .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')))
        .slice(-30);
      localStorage.setItem(WEARABLE_HISTORY_KEY, JSON.stringify(history));
    }

    const computedBaseline = computePersonalHrvBaseline(history);
    const enriched: WearableTelemetryPayload = {
      ...data,
      date: iso,
      ...(data.hrvBaseline != null
        ? { hrvBaseline: data.hrvBaseline }
        : computedBaseline != null
          ? { hrvBaseline: computedBaseline }
          : {}),
      syncedAt: data.syncedAt || new Date().toISOString(),
    };

    localStorage.setItem(WEARABLE_DAILY_KEY, JSON.stringify(enriched));
    notifyWearableUpdated();
    return enriched;
  } catch {
    return data;
  }
}

/**
 * Разобрать экспортированный JSON или CSV (Garmin / Apple Health / Oura / Whoop)
 * с колонками `date,hrv,rhr,sleep,steps` в массив записей и последний актуальный замер.
 */
export function parseWearableImportText(rawText: string): {
  daily: WearableTelemetryPayload | null;
  importedDays: WearableTelemetryPayload[];
} {
  const txt = String(rawText || '').trim();
  if (!txt) return { daily: null, importedDays: [] };

  const normalizeRow = (obj: Record<string, any>): WearableTelemetryPayload | null => {
    const hrv = Number(obj.morningHRV ?? obj.hrv ?? obj.hrvMs ?? obj.rmssd);
    const rhr = Number(obj.restingHR ?? obj.rhr ?? obj.restingHeartRate);
    const sleep = Number(obj.sleepHours ?? obj.sleep ?? obj.sleepDurationHours);
    const steps = Number(obj.steps ?? obj.stepCount);
    const dateRaw = obj.date ?? obj.day ?? obj.calendarDate;
    const out: WearableTelemetryPayload = {
      date: typeof dateRaw === 'string' && dateRaw.length >= 10 ? dateRaw.slice(0, 10) : localIsoDate(),
      source: 'garmin_import',
    };
    if (Number.isFinite(hrv) && hrv >= 10 && hrv <= 240) out.morningHRV = Math.round(hrv);
    if (Number.isFinite(rhr) && rhr >= 30 && rhr <= 140) out.restingHR = Math.round(rhr);
    if (Number.isFinite(sleep) && sleep > 0 && sleep <= 20) out.sleepHours = Math.round(sleep * 10) / 10;
    if (Number.isFinite(steps) && steps >= 0) out.steps = Math.round(steps);
    if (out.morningHRV == null && out.restingHR == null && out.sleepHours == null && out.steps == null) return null;
    return out;
  };

  if (txt.startsWith('{') || txt.startsWith('[')) {
    try {
      const parsed = JSON.parse(txt);
      const arr = Array.isArray(parsed) ? parsed : [parsed];
      const rows = arr.map(normalizeRow).filter(Boolean) as WearableTelemetryPayload[];
      const sorted = rows.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
      return { daily: sorted[sorted.length - 1] ?? null, importedDays: sorted };
    } catch {
      return { daily: null, importedDays: [] };
    }
  }

  // CSV parse
  const lines = txt.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return { daily: null, importedDays: [] };
  const sep = lines[0].includes(';') ? ';' : ',';
  const headers = lines[0].split(sep).map((h) => h.trim().toLowerCase());
  const importedDays: WearableTelemetryPayload[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(sep).map((c) => c.trim());
    const rec: Record<string, string> = {};
    headers.forEach((h, idx) => {
      rec[h] = cols[idx] ?? '';
    });
    const norm = normalizeRow({
      date: rec.date ?? rec.day ?? rec['дата'],
      morningHRV: rec.morninghrv ?? rec.hrv ?? rec.rmssd ?? rec.hrv_ms,
      restingHR: rec.restinghr ?? rec.rhr ?? rec.resting_hr ?? rec['пульс'],
      sleepHours: rec.sleephours ?? rec.sleep ?? rec.sleep_hours ?? rec['сон'],
      steps: rec.steps ?? rec['шаги'],
    });
    if (norm) importedDays.push(norm);
  }
  const sorted = importedDays.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  return { daily: sorted[sorted.length - 1] ?? null, importedDays: sorted };
}

/**
 * Попытаться синхронизировать телеметрию через нативный Capacitor Health-плагин.
 * При недоступности плагина возвращает понятный статус без выброса исключений.
 */
export async function syncNativeHealthTelemetry(): Promise<{
  ok: boolean;
  source: WearableSource | 'none';
  data?: WearableTelemetryPayload | null;
  message: string;
}> {
  const avail = getHealthBridgeAvailability();
  if (!avail.available || !avail.pluginName) {
    return {
      ok: false,
      source: 'none',
      message: avail.reason || 'Нативная синхронизация недоступна на текущей платформе.',
    };
  }

  try {
    const cap = getCapacitorObject();
    let plugin = cap?.Plugins?.[avail.pluginName];
    if (!plugin && avail.pluginName === 'Health') {
      try {
        const mod = await import('@capgo/capacitor-health');
        plugin = mod?.Health;
      } catch {
        plugin = null;
      }
    }
    if (!plugin) {
      return { ok: false, source: 'none', message: `Плагин ${avail.pluginName} не найден в Capacitor.Plugins.` };
    }

    const end = new Date();
    const start = new Date(end.getTime() - 24 * 3600 * 1000);
    const source: WearableSource = avail.platform === 'ios' ? 'apple_health' : 'health_connect';
    const collected: Partial<WearableTelemetryPayload> = {};

    // 1. Android Health Connect (`readRecords({ type, timeRangeFilter })`)
    if (typeof plugin.readRecords === 'function') {
      const tr = { type: 'between', startTime: start.toISOString(), endTime: end.toISOString() };
      const safeRecords = async (type: string): Promise<any[]> => {
        try {
          const out = await plugin.readRecords({ type, timeRangeFilter: tr });
          return Array.isArray(out?.records) ? out.records : Array.isArray(out) ? out : [];
        } catch {
          return [];
        }
      };
      const [hrvRecs, rhrRecs, sleepRecs, stepRecs] = await Promise.all([
        safeRecords('HeartRateVariabilityRmssd'),
        safeRecords('RestingHeartRate'),
        safeRecords('SleepSession'),
        safeRecords('Steps'),
      ]);
      const lastHrv = hrvRecs[hrvRecs.length - 1];
      const hrvVal = Number(lastHrv?.heartRateVariabilityMillis ?? lastHrv?.rmssd ?? lastHrv?.value);
      if (Number.isFinite(hrvVal) && hrvVal > 0) collected.morningHRV = Math.round(hrvVal);
      const lastRhr = rhrRecs[rhrRecs.length - 1];
      const rhrVal = Number(lastRhr?.beatsPerMinute ?? lastRhr?.bpm ?? lastRhr?.value);
      if (Number.isFinite(rhrVal) && rhrVal > 0) collected.restingHR = Math.round(rhrVal);
      if (sleepRecs.length > 0) {
        const ms = sleepRecs.reduce((sum, r) => {
          const sMs = Date.parse(String(r?.startTime || ''));
          const eMs = Date.parse(String(r?.endTime || ''));
          return Number.isFinite(sMs) && Number.isFinite(eMs) && eMs > sMs ? sum + (eMs - sMs) : sum;
        }, 0);
        if (ms > 0) collected.sleepHours = Math.round((ms / 3600000) * 10) / 10;
      }
      if (stepRecs.length > 0) {
        const stSum = stepRecs.reduce((sum, r) => sum + (Number(r?.count ?? r?.steps ?? 0) || 0), 0);
        if (stSum > 0) collected.steps = Math.round(stSum);
      }
    } else if (typeof plugin.queryHKitSampleType === 'function') {
      // 2. Apple HealthKit (`CapacitorHealthkit`: `queryHKitSampleType`)
      const safeHKit = async (sampleName: string): Promise<any[]> => {
        try {
          const out = await plugin.queryHKitSampleType({
            sampleName,
            startDate: start.toISOString(),
            endDate: end.toISOString(),
            limit: 50,
          });
          return Array.isArray(out?.resultData) ? out.resultData : Array.isArray(out) ? out : [];
        } catch {
          return [];
        }
      };
      const [hrvList, rhrList, sleepList, stepList] = await Promise.all([
        safeHKit('heartRateVariabilitySDNN'),
        safeHKit('restingHeartRate'),
        safeHKit('sleepAnalysis'),
        safeHKit('stepCount'),
      ]);
      const hrvVal = Number(hrvList[hrvList.length - 1]?.quantity ?? hrvList[hrvList.length - 1]?.value);
      if (Number.isFinite(hrvVal) && hrvVal > 0) collected.morningHRV = Math.round(hrvVal);
      const rhrVal = Number(rhrList[rhrList.length - 1]?.quantity ?? rhrList[rhrList.length - 1]?.value);
      if (Number.isFinite(rhrVal) && rhrVal > 0) collected.restingHR = Math.round(rhrVal);
      if (sleepList.length > 0) {
        const hrs = sleepList.reduce((acc, s) => acc + (Number(s?.duration ?? 0) || 0), 0);
        if (hrs > 0) collected.sleepHours = Math.round(hrs * 10) / 10;
      }
      if (stepList.length > 0) {
        const stepsSum = stepList.reduce((acc, s) => acc + (Number(s?.quantity ?? s?.value ?? 0) || 0), 0);
        if (stepsSum > 0) collected.steps = Math.round(stepsSum);
      }
    } else if (typeof plugin.readSamples === 'function') {
      // 3. Единый `@capgo/capacitor-health` (`requestAuthorization` + `readSamples`)
      if (typeof plugin.requestAuthorization === 'function') {
        try {
          await plugin.requestAuthorization({
            read: ['heartRateVariability', 'restingHeartRate', 'sleep', 'steps'],
          });
        } catch {
          /* non-fatal: attempt reading authorized scopes anyway */
        }
      }
      const safeCapgo = async (dataType: string): Promise<any[]> => {
        try {
          const out = await plugin.readSamples({ dataType, startDate: start.toISOString(), endDate: end.toISOString() });
          return Array.isArray(out?.samples) ? out.samples : Array.isArray(out) ? out : [];
        } catch {
          return [];
        }
      };
      const [hrvList, rhrList, sleepList, stepList] = await Promise.all([
        safeCapgo('heartRateVariability'),
        safeCapgo('restingHeartRate'),
        safeCapgo('sleep'),
        safeCapgo('steps'),
      ]);
      const hrvVal = Number(hrvList[hrvList.length - 1]?.value);
      if (Number.isFinite(hrvVal) && hrvVal > 0) collected.morningHRV = Math.round(hrvVal);
      let rhrVal = Number(rhrList[rhrList.length - 1]?.value);
      if (!Number.isFinite(rhrVal) || rhrVal <= 0) {
        const hrFallback = await safeCapgo('heartRate');
        rhrVal = Number(hrFallback[hrFallback.length - 1]?.value);
      }
      if (Number.isFinite(rhrVal) && rhrVal > 0) collected.restingHR = Math.round(rhrVal);
      if (stepList.length > 0) {
        collected.steps = Math.round(stepList.reduce((a, s) => a + (Number(s?.value ?? 0) || 0), 0));
      }
      if (sleepList.length > 0) {
        const hrs = sleepList.reduce((a, s) => a + (Number(s?.value ?? 0) || 0), 0) / 60;
        if (hrs > 0) collected.sleepHours = Math.round(hrs * 10) / 10;
      }
    } else {
      // 4. Универсальный summary-метод (`getDailySummary` / `queryAggregated` / `queryHrv`)
      const reader = plugin.getDailySummary || plugin.queryAggregated || plugin.queryHrv;
      if (typeof reader !== 'function') {
        return {
          ok: false,
          source: 'none',
          message: `Плагин ${avail.pluginName} не экспортирует поддерживаемый метод чтения метрик.`,
        };
      }
      const res = await reader.call(plugin, {
        startDate: start.toISOString(),
        endDate: end.toISOString(),
      });
      if (Number.isFinite(Number(res?.morningHRV ?? res?.hrv))) {
        collected.morningHRV = Math.round(Number(res.morningHRV ?? res.hrv));
      }
      if (Number.isFinite(Number(res?.restingHR ?? res?.rhr))) {
        collected.restingHR = Math.round(Number(res.restingHR ?? res.rhr));
      }
      if (Number.isFinite(Number(res?.sleepHours ?? res?.sleep))) {
        collected.sleepHours = Number(res.sleepHours ?? res.sleep);
      }
      if (Number.isFinite(Number(res?.steps))) {
        collected.steps = Math.round(Number(res.steps));
      }
    }

    const rawDaily: WearableTelemetryPayload = {
      date: localIsoDate(),
      source,
      ...collected,
    };

    const saved = saveWearableDaily(rawDaily, { appendHistory: true });
    return {
      ok: true,
      source,
      data: saved,
      message: `Синхронизировано через ${avail.pluginName} (${source}).`,
    };
  } catch (err) {
    return {
      ok: false,
      source: 'none',
      message: `Ошибка чтения Health-датчиков: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
