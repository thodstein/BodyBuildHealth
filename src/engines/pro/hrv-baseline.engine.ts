/**
 * hrv-baseline.engine.ts — P2: персональная HRV-база по науке (Plews 2013; Buchheit 2014; Sensors 2026).
 * Абсолютные пороги RMSSD запрещены: 20–100 мс — всё норма, сравнение только с собственной базой.
 * Метрика — lnRMSSD (лог нормализует скошенное распределение), SWC = 0.5×SD, интерпретация + CV.
 * Хранилище — тот же `he_hrv_log`, что у strength-sport/combat (REUSE, толерантный парсинг обоих форматов).
 */

import { localIsoDate } from '../../core/local-date';

export interface HrvReading {
  date: string;
  rmssd: number;
}
export interface HrvBaseline {
  n: number;
  meanRmssd: number;
  meanLn: number;
  sdLn: number;
  cvPct: number;
  swc: number;
  from: string;
  to: string;
}
export type HrvStatus = 'need_base' | 'normal' | 'reduced' | 'low' | 'elevated';

const KEY = 'he_hrv_log';
const CAP = 90;

export const HRV_PROTOCOL_NOTE =
  'Замер утром после пробуждения, сидя, 1 мин стабилизация + 1 мин запись (Plews/Buchheit). ≥3 замеров для базы, ≥5 дн/нед для точности.';

function todayIso(): string {
  // Канон календарной даты: UTC-toISOString вечером в UTC+X даёт «вчера»
  // (date-canon-census; PL-ценз pl-date-census).
  try {
    return localIsoDate();
  } catch {
    return '';
  }
}

/** Толерантное чтение: {date,hrvMs} (SS/combat) | {date,rmssd} | {date,hrv} | plain number[] (legacy-тесты). */
export function loadHrvReadings(): HrvReading[] {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    const out: HrvReading[] = [];
    arr.forEach((it: unknown, i: number) => {
      if (typeof it === 'number') {
        if (Number.isFinite(it) && it > 0) out.push({ date: `legacy-${i}`, rmssd: it });
        return;
      }
      if (it && typeof it === 'object') {
        const o = it as Record<string, unknown>;
        const v = (o.hrvMs ?? o.rmssd ?? o.hrv) as unknown;
        if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
          out.push({ date: typeof o.date === 'string' ? o.date : `legacy-${i}`, rmssd: v });
        }
      }
    });
    return out;
  } catch {
    return [];
  }
}

export function appendHrvReading(rmssd: number, date = todayIso()): HrvReading[] {
  const v = Math.round(rmssd * 10) / 10;
  if (!Number.isFinite(v) || v <= 0 || v > 300) return loadHrvReadings();
  const arr = loadHrvReadings().filter((r) => r.date !== date);
  arr.push({ date, rmssd: v });
  arr.sort((a, b) => (a.date < b.date ? -1 : 1));
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(KEY, JSON.stringify(arr.slice(-CAP).map((r) => ({ date: r.date, hrvMs: r.rmssd }))));
    }
  } catch {
    /* ignore */
  }
  return arr.slice(-CAP);
}

/** База по последним `window` замерам (минимум 3). Возвращает null без базы — красную зону не ставим. */
export function buildHrvBaseline(readings?: HrvReading[], window = 14): HrvBaseline | null {
  const all = (readings ?? loadHrvReadings()).filter((r) => r.rmssd > 0);
  const vals = all.slice(-Math.max(3, window));
  if (vals.length < 3) return null;
  const lns = vals.map((r) => Math.log(r.rmssd));
  const meanLn = lns.reduce((s, v) => s + v, 0) / lns.length;
  const sdLn = Math.sqrt(lns.reduce((s, v) => s + (v - meanLn) ** 2, 0) / lns.length);
  const meanRmssd = vals.reduce((s, r) => s + r.rmssd, 0) / vals.length;
  const sdRaw = Math.sqrt(vals.reduce((s, r) => s + (r.rmssd - meanRmssd) ** 2, 0) / vals.length);
  // Пол SWC: при сверхплотной базе 0.5×SD вырождается и любой чих — «красная зона». 0.03 ln ≈ 3% — минимальное
  // физиологически значимое изменение (Plews: типичный SWC lnRMSSD 0.05–0.10).
  const swc = Math.max(sdLn * 0.5, 0.03);
  return {
    n: vals.length,
    meanRmssd: Math.round(meanRmssd * 10) / 10,
    meanLn: Math.round(meanLn * 1000) / 1000,
    sdLn: Math.round(sdLn * 1000) / 1000,
    cvPct: meanRmssd > 0 ? Math.round((sdRaw / meanRmssd) * 1000) / 10 : 0,
    swc: Math.round(swc * 1000) / 1000,
    from: vals[0].date,
    to: vals[vals.length - 1].date,
  };
}

export interface HrvReadiness {
  status: HrvStatus;
  deltaSwc: number;
  note: string;
}

/** Готовность по отклонению сегодняшнего lnRMSSD от базы в единицах SWC. */
export function hrvReadiness(rmssdToday: number, baseline: HrvBaseline | null): HrvReadiness {
  if (!baseline || baseline.n < 3 || !(rmssdToday > 0)) {
    return {
      status: 'need_base',
      deltaSwc: 0,
      note: 'Недостаточно базы (нужно ≥3 утренних замеров) — оценка по популяционной норме запрещена.',
    };
  }
  const swc = baseline.swc > 0 ? baseline.swc : 0.05;
  const d = (Math.log(rmssdToday) - baseline.meanLn) / swc;
  const deltaSwc = Math.round(d * 10) / 10;
  if (d <= -2)
    return {
      status: 'low',
      deltaSwc,
      note: `lnRMSSD −${Math.abs(deltaSwc)} SWC от базы — красная зона, только восстановление.`,
    };
  if (d <= -1)
    return { status: 'reduced', deltaSwc, note: `lnRMSSD −${Math.abs(deltaSwc)} SWC — снижение, лёгкая сессия.` };
  if (d >= 2)
    return {
      status: 'elevated',
      deltaSwc,
      note: `lnRMSSD +${deltaSwc} SWC — парасимпатический всплеск (возможна суперкомпенсация или недовосстановление после объёма).`,
    };
  return { status: 'normal', deltaSwc, note: 'Внутри SWC-коридора базы — норма.' };
}

/** ratio для авторегуляции: против собственной базы; без базы — честный фолбэк с пометкой. */
export function hrvRatioToBaseline(
  rmssdToday: number,
  baseline: HrvBaseline | null,
): { ratio: number; hasBase: boolean } {
  if (baseline && baseline.meanRmssd > 0) {
    return { ratio: Math.round((rmssdToday / baseline.meanRmssd) * 100) / 100, hasBase: true };
  }
  return { ratio: Math.round((rmssdToday / 60) * 100) / 100, hasBase: false };
}

/* ───────────────────────── P0-Б: HRV → личная база (26.09.2026) ─────────────────────────
 *
 * Заменяет запрещённый шапкой этого файла абсолютный порог (>70 / 50–70 / <50 мс),
 * который дублировался в lms-builder и bb-volume иначе, чем у BB-скоринга
 * (`computeBBRecoveryScore`, который уже считал от базы) — то есть внутри одного
 * модуля правило было само себе противоречивым.
 *
 * Наука: Plews P.J. et al. Training adaptation and heart rate variability in elite endurance athletes:
 * opening the door to effective monitoring. Sports Med 2013;43(6):773-781 (PMID 23535808) —
 * сравнение только с СОБСТВЕННОЙ базой, абсолютные пороги не переносимы между людьми;
 * Buchheit M. Monitoring training status with HRV: a review of literature. Sports Med 2014;44(9):1323-1337
 * (PMID 24282094) — 1–3 SD/SWC от базы, порог ≤−1.5 SD устойчив к ошибочным замерам;
 * Burns M.J. et al. Validity and reliability of resting HRV compared to ECG, 24h Holter, DLB. J Clin Monit 2026
 * — потребительские устройства дают смещение ~10 % и не переносят абсолютные пороги между людьми;
 * mHealth / Computers 2025, 17(2):27, DOI 10.3390/computers17020027 — точность RMSSD у бытовых
 * датчиков ограничена, порог надо ЗАЯВЛЯТЬ (transparency), а не молча применять.
 *
 * «Повышенный HRV = хорошо» НЕ предполагается: выше базы может означать и суперкомпенсацию,
 * и недовосстановление после объёма — поэтому elevated → нейтрально (Schäfferczyk M.P., Rosenblat J.D.,
 * Eur J Appl Physiol 2022, PMID 34672385).
 */

export interface HrvRecoverySignal {
  hrvMs?: number; // сегодняшний RMSSD, мс
  hrvBaseline?: number; // личная база (среднее RMSSD), мс
  hrvBaselineZ?: number; // отклонение lnRMSSD в единицах SWC (предпочтительный способ)
}
export type HrvRecoverySource = 'z' | 'ratio' | 'none';
export interface HrvRecoveryVerdict {
  mult: number;
  source: HrvRecoverySource;
  note: string;
}

export const HRV_BASELINE_REQUIRED_NOTE =
  'HRV без личной базы объём не трогает: абсолютные пороги RMSSD не переносимы между людьми ' +
  '(норма 20–100 мс), нужны ≥3 утренних замера для базы.';

/**
 * Множитель объёма по HRV — ТОЛЬКО от личной базы (единый источник для PL/BB/прочих).
 * Границы ratio повторяют уже существующие пороги `computeBBRecoveryScore`
 * (≤0.8 → −20 баллов, ≤0.9 → −10), переведённые в множитель объёма.
 */
export function hrvRecoveryMult(sig: HrvRecoverySignal): HrvRecoveryVerdict {
  const today = Number.isFinite(sig.hrvMs) && (sig.hrvMs as number) > 0 ? (sig.hrvMs as number) : null;
  if (today == null) return { mult: 1, source: 'none', note: 'Нет замера HRV — объём не трогаем.' };
  if (Number.isFinite(sig.hrvBaselineZ)) {
    const z = Math.round((sig.hrvBaselineZ as number) * 10) / 10;
    if (z <= -2) return { mult: 0.85, source: 'z', note: `lnRMSSD ${z} SWC от базы (≤−2 SWC) — объём ×0.85.` };
    if (z <= -1) return { mult: 0.925, source: 'z', note: `lnRMSSD ${z} SWC от базы — объём ×0.925.` };
    if (z >= 2)
      return {
        mult: 1,
        source: 'z',
        note: `lnRMSSD +${z} SWC от базы — трактовка неоднозначна (суперкомпенсация или недовосстановление), объём не трогаем.`,
      };
    return { mult: 1, source: 'z', note: `lnRMSSD в коридоре базы (${z} SWC) — объём не трогаем.` };
  }
  if (Number.isFinite(sig.hrvBaseline) && (sig.hrvBaseline as number) > 0) {
    const base = sig.hrvBaseline as number;
    const ratio = today / base;
    if (ratio <= 0.8)
      return {
        mult: 0.85,
        source: 'ratio',
        note: `HRV ${Math.round(today)} мс = ${Math.round(ratio * 100)}% базы (${Math.round(base)} мс) — объём ×0.85.`,
      };
    if (ratio <= 0.9)
      return {
        mult: 0.925,
        source: 'ratio',
        note: `HRV ${Math.round(today)} мс = ${Math.round(ratio * 100)}% базы — объём ×0.925.`,
      };
    return {
      mult: 1,
      source: 'ratio',
      note: `HRV ${Math.round(today)} мс = ${Math.round(ratio * 100)}% базы (коридор 90–110%) — объём не трогаем.`,
    };
  }
  return { mult: 1, source: 'none', note: HRV_BASELINE_REQUIRED_NOTE };
}

/**
 * Сигнал из `he_hrv_log` для билдеров: сегодняшний замер + база + отклонение в SWC.
 * Явные входы билдера приоритетнее; лог — только если базы не передали (тот же REUSE,
 * что в strength-sport-builder / combat). Без базы возвращает n<3 и mult=1.
 */
export function hrvSignalFromStore(todayRmssd?: number): HrvRecoverySignal & { n: number; status: HrvStatus } {
  const base = buildHrvBaseline();
  const n = base?.n ?? 0;
  const readings = loadHrvReadings();
  const today =
    Number.isFinite(todayRmssd) && (todayRmssd as number) > 0
      ? (todayRmssd as number)
      : readings.length
        ? readings[readings.length - 1].rmssd
        : undefined;
  if (!base || !today) return { hrvMs: today, hrvBaseline: base?.meanRmssd, n, status: 'need_base' };
  const r = hrvReadiness(today, base);
  return { hrvMs: today, hrvBaseline: base.meanRmssd, hrvBaselineZ: r.deltaSwc, n, status: r.status };
}

/* ─────────────────────── D-14: расширенные HRV-метрики по RR ───────────────────────
 *
 * Чистые функции по массиву RR-интервалов (мс): pNN50, Пуанкаре (SD1/SD2) и
 * частотная область (LF/HF). В `he_hrv_log` лежит только RMSSD, поэтому UI-блок HRV
 * эти метрики пока не показывает — нужен поток сырых RR (Whoop / Health Connect RR
 * или ручной ввод). Формулы общепринятые (Task Force 1996; Brennan 2001):
 *  - pNN50 = доля соседних разниц |ΔRR| > 50 мс, %;
 *  - SD1 = sqrt(0.5·var(ΔRR)), SD2 = sqrt(2·var(RR) − 0.5·var(ΔRR));
 *  - LF 0.04–0.15 Гц, HF 0.15–0.4 Гц — периодограмма по равномерной сетке 4 Гц
 *    (линейная интерполяция RR + окно Ханна), без внешних зависимостей.
 * Абсолютные пороги-«нормы» здесь не задаются: метрики только для самонаблюдения.
 */

export interface HrvPoincare {
  /** SD1 = sqrt(0.5·var(ΔRR)), мс. */
  sd1: number;
  /** SD2 = sqrt(2·var(RR) − 0.5·var(ΔRR)), мс (под корнем не меньше 0). */
  sd2: number;
  /** SD1 / SD2; null при SD2 = 0 (например, постоянный RR). */
  ratio: number | null;
  n: number;
}

export interface HrvFrequencyMetrics {
  /** Мощность LF (0.04–0.15 Гц), мс². */
  lfMs2: number;
  /** Мощность HF (0.15–0.4 Гц), мс². */
  hfMs2: number;
  /** LF / HF; null, если HF = 0. */
  lfHfRatio: number | null;
  /** LF + HF, мс². */
  totalMs2: number;
  /** Нормализованные единицы LF, %: LF/(LF+HF)·100; null при нулевой мощности. */
  lfNu: number | null;
  /** Нормализованные единицы HF, %. */
  hfNu: number | null;
  durationSec: number;
  sampleRateHz: number;
}

export const HRV_LF_BAND_HZ: readonly [number, number] = [0.04, 0.15];
export const HRV_HF_BAND_HZ: readonly [number, number] = [0.15, 0.4];
export const HRV_FREQ_MIN_DURATION_SEC = 120;
export const HRV_FREQ_INTERP_HZ = 4;

function validRrIntervals(rr: readonly number[] | null | undefined): number[] {
  if (!Array.isArray(rr)) return [];
  const out: number[] = [];
  for (const raw of rr) {
    if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) out.push(raw);
  }
  return out;
}

function populationVariance(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  return values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
}

/**
 * pNN50, %: доля соседних разниц RR строже 50 мс среди всех пар (n − 1).
 * Невалидные RR (NaN/≤0) отбрасываются; при валидных < 2 — null.
 */
export function computePnn50(rr: readonly number[], thresholdMs = 50): number | null {
  const vals = validRrIntervals(rr);
  if (vals.length < 2) return null;
  const threshold = Number.isFinite(thresholdMs) && thresholdMs > 0 ? thresholdMs : 50;
  let over = 0;
  for (let i = 1; i < vals.length; i += 1) {
    if (Math.abs(vals[i] - vals[i - 1]) > threshold) over += 1;
  }
  return Math.round((over / (vals.length - 1)) * 1000) / 10;
}

/**
 * Метрики Пуанкаре по RR (мс): SD1, SD2, SD1/SD2.
 * Дисперсии — популяционные (деление на N), как в классических формулах эллипса.
 * Отрицательная разность под корнем SD2 (конечная выборка) зажимается в 0.
 */
export function computePoincare(rr: readonly number[]): HrvPoincare | null {
  const vals = validRrIntervals(rr);
  if (vals.length < 2) return null;
  const diffs: number[] = [];
  for (let i = 1; i < vals.length; i += 1) diffs.push(vals[i] - vals[i - 1]);
  const varRr = populationVariance(vals);
  const varDiff = populationVariance(diffs);
  const sd1Raw = Math.sqrt(Math.max(0, 0.5 * varDiff));
  const sd2Raw = Math.sqrt(Math.max(0, 2 * varRr - 0.5 * varDiff));
  const round2 = (v: number): number => Math.round(v * 100) / 100;
  return {
    sd1: round2(sd1Raw),
    sd2: round2(sd2Raw),
    ratio: sd2Raw > 0 ? round2(sd1Raw / sd2Raw) : null,
    n: vals.length,
  };
}

/**
 * Частотная область HRV: LF (0.04–0.15 Гц) и HF (0.15–0.4 Гц) по периодограмме.
 * RR интерполируется линейно на равномерную сетку 4 Гц по меткам времени ударов
 * (t[i] = сумма предыдущих RR), затем центрирование + окно Ханна + односторонняя
 * периодограмма (PSD = 2|X|²/(fs·Σw²), мощность полосы = Σ PSD·df).
 * Честный null: любой RR невалиден (NaN/≤0 — время ударов ломается) или
 * длительность записи < 120 с (2 мин — слишком мало для разрешения LF/HF).
 */
export function computeFrequencyDomain(rr: readonly number[]): HrvFrequencyMetrics | null {
  if (!Array.isArray(rr) || rr.length < 2) return null;
  const vals: number[] = [];
  for (const raw of rr) {
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return null;
    vals.push(raw);
  }
  const beatTimesSec: number[] = [0];
  for (let i = 0; i < vals.length - 1; i += 1) {
    beatTimesSec.push(beatTimesSec[i] + vals[i] / 1000);
  }
  const durationSec = beatTimesSec[beatTimesSec.length - 1];
  if (!(durationSec >= HRV_FREQ_MIN_DURATION_SEC)) return null;

  const fs = HRV_FREQ_INTERP_HZ;
  const dt = 1 / fs;
  const n = Math.floor(durationSec * fs) + 1;
  if (n < 8) return null;

  const uniform = new Float64Array(n);
  let j = 0;
  for (let i = 0; i < n; i += 1) {
    const t = i * dt;
    while (j < vals.length - 2 && beatTimesSec[j + 1] < t) j += 1;
    const t0 = beatTimesSec[j];
    const t1 = beatTimesSec[j + 1] ?? t0;
    const x0 = vals[j];
    const x1 = vals[j + 1] ?? x0;
    const frac = t1 > t0 ? Math.min(1, Math.max(0, (t - t0) / (t1 - t0))) : 0;
    uniform[i] = x0 + (x1 - x0) * frac;
  }

  let mean = 0;
  for (let i = 0; i < n; i += 1) mean += uniform[i];
  mean /= n;
  let winPower = 0;
  for (let i = 0; i < n; i += 1) {
    const w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)));
    uniform[i] = (uniform[i] - mean) * w;
    winPower += w * w;
  }
  if (!(winPower > 0)) return null;

  const df = fs / n;
  const nyquist = fs / 2;
  const kMin = Math.max(1, Math.ceil(HRV_LF_BAND_HZ[0] / df));
  const kMax = Math.min(Math.floor(n / 2), Math.floor(Math.min(HRV_HF_BAND_HZ[1], nyquist) / df));
  let lfRaw = 0;
  let hfRaw = 0;
  for (let k = kMin; k <= kMax; k += 1) {
    const f = k * df;
    const inLf = f >= HRV_LF_BAND_HZ[0] && f < HRV_LF_BAND_HZ[1];
    const inHf = f >= HRV_HF_BAND_HZ[0] && f <= HRV_HF_BAND_HZ[1];
    if (!inLf && !inHf) continue;
    let re = 0;
    let im = 0;
    const step = (2 * Math.PI * k) / n;
    for (let i = 0; i < n; i += 1) {
      const x = uniform[i];
      re += x * Math.cos(step * i);
      im -= x * Math.sin(step * i);
    }
    // Односторонняя PSD (мс²/Гц) × df = мощность бина (мс²).
    const bandPower = ((2 * (re * re + im * im)) / (fs * winPower)) * df;
    if (inLf) lfRaw += bandPower;
    else hfRaw += bandPower;
  }

  const round2 = (v: number): number => Math.round(v * 100) / 100;
  const round1 = (v: number): number => Math.round(v * 10) / 10;
  const totalRaw = lfRaw + hfRaw;
  return {
    lfMs2: round2(lfRaw),
    hfMs2: round2(hfRaw),
    lfHfRatio: hfRaw > 0 ? round2(lfRaw / hfRaw) : null,
    totalMs2: round2(totalRaw),
    lfNu: totalRaw > 0 ? round1((lfRaw / totalRaw) * 100) : null,
    hfNu: totalRaw > 0 ? round1((hfRaw / totalRaw) * 100) : null,
    durationSec: round1(durationSec),
    sampleRateHz: fs,
  };
}
