/**
 * live-hr.engine.ts — честная оценка живого пульса из Health Connect / HealthKit.
 *
 * Чистый слой без DOM и нативных импортов: нормализует сырые samples
 * `@capgo/capacitor-health`, отбрасывает мусор (не bpm, вне 30..250, без даты,
 * «будущие» метки) и решает, считать ли замер live/stale или честно сказать
 * «нет данных». Никаких синтетических/усреднённых значений.
 */

export const LIVE_HR_BPM_MIN = 30;
export const LIVE_HR_BPM_MAX = 250;
export const LIVE_HR_STALE_MS = 30_000;

/** Допустимое опережение метки времени часов сэмпла относительно now (мс). */
const LIVE_HR_FUTURE_SKEW_MS = 120_000;
const LIVE_HR_SOURCE_MAX_LEN = 40;

export type LiveHrStatus = 'idle' | 'unsupported' | 'permission_denied' | 'no_data' | 'live' | 'stale';

export interface LiveHrState {
  status: LiveHrStatus;
  bpm: number | null;
  sampleAt: number | null;
  source: string | null;
  ageSec: number | null;
  updatedAt: number | null;
  reason?: string;
}

type NormalizedHeartRateSample = {
  bpm: number;
  sampleAt: number;
  source: string | null;
};

function resolveNow(now?: number): number {
  return typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
}

export function emptyLiveHrState(status: LiveHrStatus = 'idle', reason?: string): LiveHrState {
  return {
    status,
    bpm: null,
    sampleAt: null,
    source: null,
    ageSec: null,
    updatedAt: null,
    ...(reason ? { reason } : {}),
  };
}

/**
 * Нормализовать один сырой sample пульса. Возвращает null, если значение
 * недостоверно: не конечное число, не bpm, вне 30..250, нет валидной даты
 * или метка времени «из будущего» больше чем на 2 минуты.
 */
export function normalizeHeartRateSample(raw: unknown, now?: number): NormalizedHeartRateSample | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;

  if (typeof rec.value !== 'number' || !Number.isFinite(rec.value)) return null;
  const bpm = Math.round(rec.value);
  if (bpm < LIVE_HR_BPM_MIN || bpm > LIVE_HR_BPM_MAX) return null;

  // Если unit задан, принимаем только bpm (без конвертации из неизвестных единиц).
  if (rec.unit !== undefined && rec.unit !== null) {
    if (typeof rec.unit !== 'string' || rec.unit.trim().toLowerCase() !== 'bpm') return null;
  }

  const endMs = typeof rec.endDate === 'string' ? Date.parse(rec.endDate) : Number.NaN;
  const startMs = typeof rec.startDate === 'string' ? Date.parse(rec.startDate) : Number.NaN;
  const sampleAt = Number.isFinite(endMs) ? endMs : Number.isFinite(startMs) ? startMs : Number.NaN;
  if (!Number.isFinite(sampleAt)) return null;

  const nowMs = resolveNow(now);
  if (sampleAt > nowMs + LIVE_HR_FUTURE_SKEW_MS) return null;

  let source: string | null = null;
  if (typeof rec.sourceName === 'string') {
    const trimmed = rec.sourceName.trim();
    if (trimmed.length > 0 && trimmed.length <= LIVE_HR_SOURCE_MAX_LEN) source = trimmed;
  }

  return { bpm, sampleAt, source };
}

/** Выбрать валидный sample с максимальным sampleAt (при равенстве — последний). */
export function pickLatestHeartRate(samples: unknown, now?: number): NormalizedHeartRateSample | null {
  if (!Array.isArray(samples)) return null;
  let latest: NormalizedHeartRateSample | null = null;
  for (const raw of samples) {
    const normalized = normalizeHeartRateSample(raw, now);
    if (!normalized) continue;
    if (!latest || normalized.sampleAt >= latest.sampleAt) latest = normalized;
  }
  return latest;
}

/**
 * Оценить состояние пульса по свежим samples. Если свежих валидных samples нет,
 * но есть previous с bpm/sampleAt — сохраняем последний известный замер и честно
 * состариваем его (live/stale), не выдумывая новое значение.
 */
export function evaluateLiveHr(
  samples: unknown,
  opts: { now?: number; staleMs?: number; previous?: LiveHrState | null },
): LiveHrState {
  const nowMs = resolveNow(opts.now);
  const staleMs =
    typeof opts.staleMs === 'number' && Number.isFinite(opts.staleMs) && opts.staleMs >= 0
      ? opts.staleMs
      : LIVE_HR_STALE_MS;

  const latest = pickLatestHeartRate(samples, nowMs);
  if (latest) {
    const ageMs = nowMs - latest.sampleAt;
    return {
      status: ageMs <= staleMs ? 'live' : 'stale',
      bpm: latest.bpm,
      sampleAt: latest.sampleAt,
      source: latest.source,
      ageSec: Math.max(0, Math.round(ageMs / 1000)),
      updatedAt: nowMs,
    };
  }

  const previous = opts.previous;
  if (
    previous &&
    typeof previous.bpm === 'number' &&
    Number.isFinite(previous.bpm) &&
    typeof previous.sampleAt === 'number' &&
    Number.isFinite(previous.sampleAt)
  ) {
    const ageMs = nowMs - previous.sampleAt;
    return {
      status: ageMs <= staleMs ? 'live' : 'stale',
      bpm: previous.bpm,
      sampleAt: previous.sampleAt,
      source: previous.source ?? null,
      ageSec: Math.max(0, Math.round(ageMs / 1000)),
      updatedAt: nowMs,
    };
  }

  return {
    status: 'no_data',
    bpm: null,
    sampleAt: null,
    source: null,
    ageSec: null,
    updatedAt: nowMs,
  };
}

/** Человекочитаемая подпись статуса пульса для UI (честные состояния). */
export function liveHrLabel(state: LiveHrState | null | undefined): string {
  if (!state) return 'Пульс — ожидание';
  switch (state.status) {
    case 'live':
      return state.bpm != null ? `Пульс ${state.bpm}` : 'Пульс — нет данных';
    case 'stale':
      return state.bpm != null ? `Пульс ${state.bpm} · ${state.ageSec ?? 0} с назад` : 'Пульс — нет данных';
    case 'no_data':
      return 'Пульс — нет данных';
    case 'permission_denied':
      return 'Пульс — нет доступа';
    case 'unsupported':
      return 'Пульс — Health-приложение недоступно';
    case 'idle':
    default:
      return 'Пульс — ожидание';
  }
}
