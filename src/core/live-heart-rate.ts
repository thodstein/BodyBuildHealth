/**
 * live-heart-rate.ts — near-real-time polling пульса через @capgo/capacitor-health.
 *
 * Плагин берётся динамически из `window.Capacitor.Plugins` (без статических импортов
 * нативных пакетов), поэтому web/Telegram/эмулятор без плагина честно получают
 * статус unsupported/no_data, а не выдуманные bpm.
 */
import { LIVE_HR_STALE_MS, emptyLiveHrState, evaluateLiveHr, type LiveHrState } from '../engines/live-hr.engine';

export interface LiveHrWatchHandle {
  stop(): void;
}

export interface LiveHrWatchOptions {
  onUpdate: (s: LiveHrState) => void;
  intervalMs?: number;
  staleMs?: number;
  lookbackMs?: number;
  now?: () => number;
  plugin?: any;
  /**
   * Явное действие пользователя («Включить пульс»): разрешено показать системный
   * запрос доступа. По умолчанию false — старт тренировки не открывает окно
   * разрешений Health Connect/HealthKit повторно после отказа.
   */
  requestPermission?: boolean;
}

const DEFAULT_INTERVAL_MS = 10_000;
const MIN_INTERVAL_MS = 5_000;
const DEFAULT_LOOKBACK_MS = 45_000;
const SAMPLE_LIMIT = 20;

const PLUGIN_NAMES = ['Health', 'HealthPlugin', 'HealthConnect', 'HealthConnectPlugin', 'CapacitorHealthkit'] as const;

function getCapacitorPlugins(): Record<string, any> | null {
  try {
    if (typeof window === 'undefined') return null;
    const cap = (window as unknown as { Capacitor?: any }).Capacitor;
    const plugins = cap?.Plugins;
    return plugins && typeof plugins === 'object' ? (plugins as Record<string, any>) : null;
  } catch {
    return null;
  }
}

function resolveHealthPlugin(): any | null {
  const plugins = getCapacitorPlugins();
  if (!plugins) return null;
  for (const name of PLUGIN_NAMES) {
    const candidate = plugins[name];
    if (candidate && typeof candidate.readSamples === 'function') return candidate;
  }
  return null;
}

/**
 * Есть ли смысл догружать JS-обёртку `@capgo/capacitor-health` в этом рантайме.
 * На нативном Capacitor пробуем всегда: импорт локальный, а если нативный плагин
 * отсутствует в сборке — вызовы честно упадут в unsupported. В web/Telegram
 * (isNativePlatform() === false) не грузим.
 */
function canAttemptDynamicHealthImport(): boolean {
  try {
    if (typeof window === 'undefined') return false;
    const cap = (window as unknown as { Capacitor?: any }).Capacitor;
    if (!cap || typeof cap !== 'object') return false;
    return typeof cap.isNativePlatform === 'function' && cap.isNativePlatform() === true;
  } catch {
    return false;
  }
}

function resolveInterval(intervalMs?: number): number {
  if (typeof intervalMs !== 'number' || !Number.isFinite(intervalMs)) return DEFAULT_INTERVAL_MS;
  return Math.max(MIN_INTERVAL_MS, intervalMs);
}

function resolvePositive(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

function errorText(err: unknown): string {
  if (err == null) return '';
  if (typeof err === 'string') return err;
  if (typeof err === 'object') {
    const e = err as Record<string, unknown>;
    const parts = [e.message, e.errorMessage, e.reason, e.code]
      .filter((p) => p != null && p !== '')
      .map((p) => String(p));
    if (parts.length > 0) return parts.join(' ');
  }
  return String(err);
}

function isPermissionError(text: string): boolean {
  return /permission|denied|unauthori[sz]ed|not\s+authori[sz]ed|cancel|dismiss|not\s+granted/i.test(text);
}

function hasHeartRate(value: unknown): boolean {
  return Array.isArray(value) && value.includes('heartRate');
}

function isReadAuthorized(status: any): boolean {
  if (!status || typeof status !== 'object') return false;
  return hasHeartRate(status.readAuthorized) && !hasHeartRate(status.readDenied);
}

function isReadDenied(status: any): boolean {
  return !!status && typeof status === 'object' && hasHeartRate(status.readDenied);
}

function stateChangeKey(state: LiveHrState): string {
  return [state.status, state.bpm, state.sampleAt, state.ageSec, state.source, state.reason ?? ''].join('|');
}

/**
 * Запустить опрос пульса. Сразу проверяет доступность/разрешения и читает свежие
 * samples, затем опрашивает каждые `intervalMs` (по умолчанию 10 с, не чаще 5 с).
 * `onUpdate` вызывается только при изменении состояния; `stop()` глушит поздние
 * обновления и очищает interval.
 */
export function startLiveHeartRateWatch(opts: LiveHrWatchOptions): LiveHrWatchHandle {
  const intervalMs = resolveInterval(opts.intervalMs);
  const staleMs = resolvePositive(opts.staleMs, LIVE_HR_STALE_MS);
  const lookbackMs = resolvePositive(opts.lookbackMs, DEFAULT_LOOKBACK_MS);
  const now = opts.now ?? (() => Date.now());

  let stopped = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  let previous: LiveHrState | null = null;
  let lastEmittedKey: string | null = null;
  let inFlight = false;

  const emit = (state: LiveHrState) => {
    if (stopped) return;
    const key = stateChangeKey(state);
    if (key === lastEmittedKey) return;
    lastEmittedKey = key;
    try {
      opts.onUpdate(state);
    } catch {
      /* ошибки подписчика не должны ломать опрос */
    }
  };

  const halt = () => {
    stopped = true;
    if (timer != null) {
      clearInterval(timer);
      timer = null;
    }
  };

  let plugin = opts.plugin !== undefined ? opts.plugin : resolveHealthPlugin();
  // Прокси Health кладёт в Capacitor.Plugins только после импорта JS-обёртки
  // плагина. На свежем запуске APK её ещё нет — догружаем динамически, иначе
  // live-HR навсегда останется «недоступен». Явно переданный opts.plugin
  // (включая null в тестах) не подменяем.
  const allowDynamicPlugin = opts.plugin === undefined;
  // Системный запрос разрешений — только по явному действию пользователя.
  const allowRequest = opts.requestPermission === true;

  const readAndEvaluate = async () => {
    if (stopped || inFlight) return;
    inFlight = true;
    const rawNow = now();
    const nowMs = Number.isFinite(rawNow) ? rawNow : Date.now();
    try {
      const res = await plugin.readSamples({
        dataType: 'heartRate',
        startDate: new Date(nowMs - lookbackMs).toISOString(),
        endDate: new Date(nowMs).toISOString(),
        limit: SAMPLE_LIMIT,
        ascending: true,
      });
      if (stopped) return;
      const samples = res && typeof res === 'object' ? (res as { samples?: unknown }).samples : undefined;
      const state = evaluateLiveHr(samples, { now: nowMs, staleMs, previous });
      previous = state;
      emit(state);
    } catch (err) {
      if (stopped) return;
      const msg = errorText(err);
      if (isPermissionError(msg)) {
        emit(emptyLiveHrState('permission_denied'));
        halt();
        return;
      }
      emit(emptyLiveHrState('no_data', msg || 'Ошибка чтения пульса'));
    } finally {
      inFlight = false;
    }
  };

  const startPolling = () => {
    if (stopped || timer != null) return;
    void readAndEvaluate();
    timer = setInterval(() => {
      void readAndEvaluate();
    }, intervalMs);
  };

  const init = async () => {
    try {
      if (stopped) return;

      if (!plugin || typeof plugin.readSamples !== 'function') {
        if (allowDynamicPlugin && canAttemptDynamicHealthImport()) {
          try {
            const mod: any = await import('@capgo/capacitor-health');
            const candidate = mod?.Health ?? mod?.default ?? null;
            if (candidate && typeof candidate.readSamples === 'function') plugin = candidate;
          } catch {
            /* web/без плагина — честный unsupported ниже */
          }
        }
        if (stopped) return;
        if (!plugin || typeof plugin.readSamples !== 'function') {
          emit(emptyLiveHrState('unsupported'));
          halt();
          return;
        }
      }

      if (typeof plugin.isAvailable === 'function') {
        let availability: any;
        try {
          availability = await plugin.isAvailable();
        } catch (err) {
          if (stopped) return;
          const msg = errorText(err);
          if (isPermissionError(msg)) {
            emit(emptyLiveHrState('permission_denied'));
            halt();
          } else {
            emit(emptyLiveHrState('unsupported', msg || 'Health Connect недоступен'));
            halt();
          }
          return;
        }
        if (stopped) return;
        if (availability && typeof availability === 'object' && availability.available === false) {
          const reason =
            typeof availability.reason === 'string' && availability.reason.trim()
              ? availability.reason
              : 'Health Connect недоступен';
          emit(emptyLiveHrState('unsupported', reason));
          halt();
          return;
        }
      }

      const hasCheck = typeof plugin.checkAuthorization === 'function';
      const hasRequest = typeof plugin.requestAuthorization === 'function';

      if (hasCheck) {
        let status: any = await plugin.checkAuthorization({ read: ['heartRate'] });
        if (stopped) return;
        if (!isReadAuthorized(status)) {
          if (allowRequest && hasRequest) {
            status = await plugin.requestAuthorization({ read: ['heartRate'] });
            if (stopped) return;
            if (!isReadAuthorized(status) || isReadDenied(status)) {
              emit(emptyLiveHrState('permission_denied'));
              halt();
              return;
            }
          } else {
            // Без явного действия не показываем системный запрос на каждом старте.
            emit(emptyLiveHrState('permission_denied'));
            halt();
            return;
          }
        }
      } else if (hasRequest) {
        if (!allowRequest) {
          emit(emptyLiveHrState('permission_denied'));
          halt();
          return;
        }
        // checkAuthorization нет: просим доступ один раз по явному действию; явный
        // отказ — permission_denied, иначе пробуем читать (HealthKit на iOS не
        // раскрывает факт разрешения на чтение).
        const status = await plugin.requestAuthorization({ read: ['heartRate'] });
        if (stopped) return;
        if (isReadDenied(status)) {
          emit(emptyLiveHrState('permission_denied'));
          halt();
          return;
        }
      }

      startPolling();
    } catch (err) {
      if (stopped) return;
      const msg = errorText(err);
      if (isPermissionError(msg)) {
        emit(emptyLiveHrState('permission_denied'));
      } else {
        emit(emptyLiveHrState('no_data', msg || 'Ошибка доступа к пульсу'));
      }
      halt();
    }
  };

  void init();

  return { stop: () => halt() };
}
