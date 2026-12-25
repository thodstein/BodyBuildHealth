import { localIsoDate, localIsoDateOffset } from '../core/local-date';
import { getWeightLog, getMeasurementsLog } from './profile-store';
import { loadEntries as loadBodyCompEntries } from './body-composition.engine';
import { getLabDiary, getMarkerHistory, getLabDiaryStats } from './lab-diary.engine';
import { strengthDiary } from './strength-diary.engine';
import { loadSessions as loadWorkoutSessions } from './workout-logger.engine';
import { getSymptomDiary, getSymptomDiaryStats, getSymptomDiarySummary, getSymptomChartData } from './symptom-diary.engine';
import { loadMetrics, getMetricsHistory, getRollingAverages, weightTrend } from './profile-settings.engine';
import { getBpEntries, getAvgBp } from '../core/bp-hr-data';
import { getProfile, updateProfile } from '../core/profile-manager';
import { loadReadinessHistory } from '../ui/screens/TrainingScreen_parts/readiness-history';
import { getScoreHistory } from './score-history';
import { analyzeMeasurements, loadMeasurements } from './log-analytics-progression.engine';
import { getExerciseById } from '../core/exercise-catalog';
import { readRiskBridge } from './risk-bridge';
import {
  getLabNorm, LFT_ULN, UA_ULN, FEMALE_HORMONE_ULN, FEMALE_HORMONE_BANDS,
  HCT_THRESHOLDS, HGB_THRESHOLDS, LFT_STAGE_ULN, E2_PG_TO_PMOL, PRL_NG_TO_MIU,
} from './lab-norms.engine';
import { cycleState, phaseHormoneBand, phaseUnionBand, type CycleState, type PhaseHormone } from './female-cycle-phase.engine';
import { DEFAULT_DOSAGES } from '../data/support-database';
import { defaultDoseUnit } from '../data/dose-units';
import { boundProvesSide, type LabBound } from '../core/lab-bound';
import { supportNameRu } from '../data/support-names';
import { POTASSIUM_ACTION } from '../data/potassium-action-thresholds';
import type { BodyMeasurement } from './log-analytics-progression.engine';
import type { BodyCompEntry } from './body-composition.engine';
import type { UnifiedSettings } from '../core/types';
import type { RiskBridgeData } from './risk-bridge';

/* ─── Типы ─── */

export interface ReportMeta {
  type: 'weekly' | 'monthly';
  dateFrom: string;
  dateTo: string;
  generatedAt: string;
  userName: string;
  age?: number;
  sex?: string;
  period: 'mass' | 'cut' | 'maintenance';
  courseWeek?: number;
  coursePhase?: string;
  /** Проход 77: фаза цикла на дату отчёта (только для женского профиля с датой). */
  cyclePhase?: { label: string; cycleDay: number; cycleLength: number };
}

export interface ReportMetric {
  label: string;
  unit: string;
  prev?: number | string | null | undefined;
  current?: number | string | null | undefined;
  /**
   * Проход 143: знак границы бланка у текущего и прошлого значения.
   *
   * Число в отчёт идёт как есть (статус и динамика считаются по числу), но
   * печатать его без знака нельзя: «Ферритин >1000» — не измерение 1000, а
   * «не меньше 1000». Отчёт печатает знак через `labValueLabelHtml`.
   */
  bound?: LabBound;
  prevBound?: LabBound;
  refLow?: number | null | undefined;
  refHigh?: number | null | undefined;
  delta?: number | null;
  deltaPct?: number | null;
  trend?: 'up' | 'down' | 'stable' | 'new' | 'no_data';
  status?: 'normal' | 'warning' | 'critical' | 'info';
  /**
   * Проход 154: почему вердикта по норме нет.
   *
   * `'bound'` — число обрезано границей, и она не доказывает сторону («СРБ <0.5»
   * при норме 0–5). `'no_norm'` — нормы для маркера нет вовсе. Раньше статус
   * просто отсутствовал, а HTML печатал серое «—»: в отчёте для врача запись
   * выглядела как «смотреть нечего», а не как «вердикта нет».
   */
  unproven?: 'bound' | 'no_norm';
  sparkline?: number[];
  note?: string;
}

export interface ReportSection {
  id: string;
  title: string;
  icon: string;
  metrics: ReportMetric[];
}

export interface ProgressPhoto {
  date: string;
  dataUrl: string;
  angle: 'front' | 'side' | 'back' | 'other';
  label?: string;
}

export interface SupportScheduleSection {
  course: {
    isActive: boolean;
    startDate: string;
    weekCurrent: number;
    weekTotal: number;
    phase: string;
    substances: Array<{
      id: string;
      name: string;
      doseDisplay: string;
      route: 'inject' | 'oral';
      frequency: string;
      startWeek: number;
      endWeek: number;
      isAAS: boolean;
      potencyFactor?: number;
      className?: string;
    }>;
  };
  schedule: {
    morning: Array<{ id: string; name: string; dose: string; timing: string; mechanism?: string; warnings?: string[] }>;
    afternoon: Array<{ id: string; name: string; dose: string; timing: string; mechanism?: string; warnings?: string[] }>;
    evening: Array<{ id: string; name: string; dose: string; timing: string; mechanism?: string; warnings?: string[] }>;
  };
  supplements: Array<{ id: string; name: string; doseMg: number; unit: string; notes?: string; source: 'profile' | 'support_plan' | 'favorites' }>;
  medications: Array<{ id: string; name: string; doseMg: number; unit: string; frequency: string; notes?: string; source: 'profile' | 'support_plan' }>;
  monitoring: Array<{ marker: string; when: string; targetRange?: string }>;
  pillBurden: { totalSubstances: number; pillsPerDay: number; morning: number; afternoon: number; evening: number; feasibility: string };
  depletionWarnings: Array<{ depleter: string; depleted: string; recommendation: string }>;
  conflicts: Array<{ a: string; b: string; effect: string; severity: string; advice: string }>;
}

export interface ReportRecommendation {
  section: string;
  priority: 'critical' | 'warning' | 'info';
  text: string;
}

export interface ComprehensiveReport {
  meta: ReportMeta;
  sections: ReportSection[];
  support: SupportScheduleSection;
  userNotes: string;
  recommendations: ReportRecommendation[];
  pedRisk?: RiskBridgeData;
  trends?: {
    weightWeekly: { week: string; kg: number }[];
    hrvWeekly: { week: string; avg: number }[];
    volumeWeekly: { week: string; tonnes: number }[];
    riskWeekly: { week: string; score: number }[];
  };
  photos?: ProgressPhoto[];
}

/* ─── Утилиты ─── */

function todayIso(): string { return localIsoDate(); }

function daysBetween(a: string, b: string): number {
  return Math.round((new Date(b).getTime() - new Date(a).getTime()) / (1000 * 60 * 60 * 24));
}

export function computeDelta(prev: number | null | undefined, current: number | null | undefined): { delta: number | null; deltaPct: number | null; trend: 'up' | 'down' | 'stable' | 'new' | 'no_data' } {
  if (prev == null || current == null || isNaN(prev as number) || isNaN(current as number)) {
    return { delta: null, deltaPct: null, trend: 'no_data' };
  }
  const d = current - prev;
  const pct = prev !== 0 ? (d / Math.abs(prev)) * 100 : 0;
  if (Math.abs(pct) < 1) {
    return { delta: d, deltaPct: pct, trend: 'stable' };
  }
  return { delta: d, deltaPct: pct, trend: d > 0 ? 'up' : 'down' };
}

function computeSparkline<T>(entries: T[], field: keyof T, dateFrom: string, dateTo: string): number[] {
  const filtered = entries
    .filter(e => (e as any).date >= dateFrom && (e as any).date <= dateTo)
    .sort((a, b) => ((a as any).date as string).localeCompare((b as any).date as string));
  return filtered.map(e => Number((e as any)[field])).filter(v => !isNaN(v));
}

export function assignStatus(metric: ReportMetric): void {
  if (metric.current == null || (typeof metric.current === 'number' && isNaN(metric.current))) {
    metric.status = 'info';
    return;
  }
  const cur = typeof metric.current === 'number' ? metric.current : parseFloat(String(metric.current));
  const low = metric.refLow ?? undefined;
  const high = metric.refHigh ?? undefined;
  if (!isNaN(cur) && (low !== undefined || high !== undefined)) {
    // Проход 143: у обрезанного числа сторона берётся из знака. «>5» при норме
    // 30–400 — не «в норме» и не «ниже нормы»: истинное значение может быть
    // любым. «>400» при верхней 400 — уже высокое (сравнение нестрогое).
    const side = metric.bound
      ? boundProvesSide(metric.bound, cur, low, high)
      : undefined;
    // Проход 154: норма бывает односторонней (у общего холестерина есть только
    // верх). Раньше такой маркер вовсе не получал вердикта — точное 4.5 при
    // верхней 5.2 печаталось серым «—», будто анализ не читался.
    const outOfRange = (low !== undefined && cur < low) || (high !== undefined && cur > high);
    const farOut = (low !== undefined && cur < low * 0.7) || (high !== undefined && cur > high * 1.3);
    if (metric.bound) {
      if (side) {
        metric.status = farOut ? 'critical' : 'warning';
      }
      // Нет доказанной стороны — сравнение числа с нормой не наш вердикт.
    } else if (outOfRange) {
      metric.status = farOut ? 'critical' : 'warning';
    } else {
      metric.status = 'normal';
    }
  }
  if (metric.status == null && metric.deltaPct != null) {
    metric.status = Math.abs(metric.deltaPct) > 20 ? 'warning' : 'normal';
  }
  // Проход 154: молчаливого «—» больше нет — запись без вердикта называет себя.
  if (metric.status == null && Number.isFinite(cur)) {
    metric.unproven = metric.bound ? 'bound' : 'no_norm';
  }
}

function formatNum(v: number | string | undefined): string {
  if (v === undefined || v === null) return '—';
  if (typeof v === 'number') return v % 1 === 0 ? String(v) : v.toFixed(1);
  return String(v);
}

function readJsonSafe<T>(key: string, fallback: T): T {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
}

/* ─── Gather-функции ─── */

function gatherAnthropometry(dateFrom: string, dateTo: string): ReportSection {
  const bodyComp = loadBodyCompEntries();
  const measurements = loadMeasurements();
  const weightLog = getWeightLog();

  const recentComp = bodyComp.filter(e => e.date >= dateFrom && e.date <= dateTo);
  const prevComp = bodyComp.filter(e => e.date < dateFrom).sort((a, b) => b.date.localeCompare(a.date));

  const prevWeight = prevComp.length > 0 ? prevComp[0].weightKg : (weightLog.length > 0 ? weightLog[0].weight : null);
  const curWeight = recentComp.length > 0 ? recentComp[recentComp.length - 1].weightKg : (weightLog.length > 0 ? weightLog[weightLog.length - 1].weight : null);

  const metrics: ReportMetric[] = [
    {
      label: 'Вес', unit: 'кг', prev: prevWeight, current: curWeight,
      sparkline: computeSparkline(bodyComp, 'weightKg', dateFrom, dateTo),
      note: curWeight && prevWeight ? `Δ: ${(curWeight - prevWeight).toFixed(1)} кг` : undefined,
    },
    {
      label: '% жира', unit: '%', prev: prevComp.length > 0 ? prevComp[0].bodyFatPercent : undefined,
      current: recentComp.length > 0 ? recentComp[recentComp.length - 1].bodyFatPercent : undefined,
      sparkline: computeSparkline(bodyComp, 'bodyFatPercent', dateFrom, dateTo),
    },
  ];

  if (recentComp.length > 0 || prevComp.length > 0) {
    const prevEntry = prevComp[0] || recentComp[0];
    const curEntry = recentComp.length > 0 ? recentComp[recentComp.length - 1] : undefined;
    const lbmPrev = prevEntry && prevEntry.weightKg && prevEntry.bodyFatPercent ? prevEntry.weightKg * (1 - prevEntry.bodyFatPercent / 100) : undefined;
    const lbmCur = curEntry && curEntry.weightKg && curEntry.bodyFatPercent ? curEntry.weightKg * (1 - curEntry.bodyFatPercent / 100) : undefined;
    metrics.push({ label: 'Мышечная масса (LBM)', unit: 'кг', prev: lbmPrev, current: lbmCur });
  }

  const measFields: Array<{ key: keyof BodyMeasurement; label: string }> = [
    { key: 'waistCm', label: 'Талия' }, { key: 'hipCm', label: 'Бёдра' }, { key: 'chestCm', label: 'Грудь' },
    { key: 'shoulderCm', label: 'Плечо' }, { key: 'neckCm', label: 'Шея' },
    { key: 'armLeftCm', label: 'Бицепс L' }, { key: 'armRightCm', label: 'Бицепс R' },
    { key: 'forearmLeftCm', label: 'Предплечье L' }, { key: 'forearmRightCm', label: 'Предплечье R' },
    { key: 'thighLeftCm', label: 'Бедро L' }, { key: 'thighRightCm', label: 'Бедро R' },
    { key: 'calfLeftCm', label: 'Голень L' }, { key: 'calfRightCm', label: 'Голень R' },
  ];

  const recentMeas = measurements.filter(e => e.date >= dateFrom && e.date <= dateTo);
  const prevMeas = measurements.filter(e => e.date < dateFrom).sort((a, b) => b.date.localeCompare(a.date));

  measFields.forEach(({ key, label }) => {
    const prevVal = prevMeas.length > 0 ? prevMeas[0][key] : undefined;
    const curVal = recentMeas.length > 0 ? recentMeas[recentMeas.length - 1][key] : undefined;
    if (prevVal !== undefined || curVal !== undefined) {
      metrics.push({
        label, unit: 'см', prev: prevVal ?? undefined, current: curVal ?? undefined,
        sparkline: computeSparkline(measurements, key, dateFrom, dateTo),
      });
    }
  });

  return {
    id: 'anthropometry', title: 'Антропометрия', icon: '📐', metrics };
}

type ReportSex = 'male' | 'female';

/**
 * Женский гормональный референс: фаза известна — её коридор, иначе объединение
 * фаз (`phaseUnionBand`). Пересчёт в единицы отчёта — только для E2: бэнды E2 в
 * пг/мл, а колонка отчёта в пмоль/л. ЛГ/ФСГ не округляем — 1.5 МЕ/л это норма,
 * а не «2».
 */
function femalePhaseRefs(marker: PhaseHormone, cycle: CycleState | null): { refLow: number; refHigh: number } {
  const band = phaseHormoneBand(marker, cycle?.phase) ?? phaseUnionBand(marker);
  if (marker === 'E2') {
    return { refLow: Math.round(band.low * E2_PG_TO_PMOL), refHigh: Math.round(band.high * E2_PG_TO_PMOL) };
  }
  return { refLow: band.low, refHigh: band.high };
}

/**
 * Единица отчёта и единица резолвера — одна и та же шкала.
 *
 * Проход 165: отчёт печатает свою подпись единицы («µmol/L», «10⁹/L»,
 * «µIU/mL»), а резолвер — UCUM-канон («umol/L», «10^9/L», «mIU/L»). Сравнивать
 * строки как есть нельзя: одна и та же шкала записана по-разному. Приводим к
 * ключу без регистра, значков и разделителей; активность mIU/L и µIU/mL — одна
 * величина (1:1), поэтому они тоже равны.
 */
function sameUnit(reportUnit: string, resolverUnit: string): boolean {
  const canon = (u: string) => String(u || '')
    .toLowerCase()
    .replace(/[µμ]/g, 'u')
    .replace(/⁹/g, '9')
    .replace(/\^/g, '')
    .replace(/\s/g, '');
  const a = canon(reportUnit);
  const b = canon(resolverUnit);
  if (!a || !b) return false;
  if (a === b) return true;
  // Единицы активности: mIU/L ≡ µIU/mL (обе — 10⁻³ МЕ на литр).
  const act = (u: string) => (u === 'miu/l' || u === 'uiu/ml' ? 'uitre' : u);
  // D-димер: мг/л и мкг/мл — одна концентрация (1 мг/л = 1 мкг/мл).
  const mass = (u: string) => (u === 'mg/l' ? 'ugtre' : u === 'ug/ml' ? 'ugtre' : u);
  return act(a) === act(b) || mass(a) === mass(b);
}

/**
 * Референсы отчёта по полу (проход 76) — из единственного резолвера норм.
 *
 * До него `gatherLabs` держала собственную таблицу (АЛТ/АСТ 40, ГГТ 60,
 * креатинин 110, HGB 160, HCT 50, PRL 400): четвёртая шкала рядом с резолвером,
 * карточками K0–K10 и панелями, и вся мужская. Женщина читала в отчёте
 * «Референс: 0 – 40» у АЛТ (её ВГН 31), «120 – 160 г/л» у HGB (её 120–150),
 * «36 – 50 %» у HCT (её верх 48) — и получала статус «норма» на отклонении.
 *
 * `cycle` (проход 77) — фаза цикла на дату отчёта: когда дата последней
 * менструации известна, женские E2/ЛГ/ФСГ печатаются коридором ЭТОЙ фазы, а не
 * объединением («лютеиновая 70–500 пг/мл» вместо «по фазе»). Нет даты — прежнее
 * объединение фаз.
 *
 * Проход 165: остальные маркеры больше не читают свою таблицу рядом с
 * резолвером — норма берётся из `getLabNorm` (глюкоза 3.9–5.6 вместо 3.5–5.5,
 * лейкоциты 4–9 вместо 4–10, Т4 свободный 10–19 вместо 10–22, ЛПВП 0.9–1.5
 * вместо 1.0–2.5, инсулин 3–17 вместо 2.6–24.9, мочевина до 7.1 вместо 8.3).
 * Число резолвера берётся только когда его единица — та же шкала, что подпись
 * отчёта; иначе остаётся число таблицы (`null`), потому что мужские строки
 * гормонов в отчёте записаны в других единицах (TT нмоль/л, E2 пмоль/л).
 */
function sexRefs(
  code: string,
  sex: ReportSex,
  cycle: CycleState | null,
  markerCode?: string,
  unit?: string,
): { refLow?: number; refHigh?: number } | null {
  switch (code) {
    case 'Пролактин': {
      // В резолвере PRL — в нг/мл (2–15), отчёт — в мМЕ/л: единицы разные.
      // Женская норма — из бэндов приложения (они уже в мМЕ/л), мужская — из
      // резолвера через общий множитель 21.2. Прежние 80–400 брались «на глаз»:
      // верх 400 мМЕ/л ≈ 18.9 нг/мл — выше резолверной ВГН 15 нг/мл.
      if (sex === 'female') {
        return {
          refLow: FEMALE_HORMONE_BANDS.PRL.range.low,
          refHigh: FEMALE_HORMONE_BANDS.PRL.range.high,
        };
      }
      const n = getLabNorm('PRL', 'male');
      return {
        refLow: n ? Math.round(n.lln * PRL_NG_TO_MIU) : 80,
        refHigh: n ? Math.round(n.uln * PRL_NG_TO_MIU) : 400,
      };
    }
    case 'Эстрадиол':
      // Мужская строка (40–160 пмоль/л) не меняется. У женщины — коридор ЕЁ фазы
      // (фолл. 40–200 / лют. 70–500 пг/мл), а без даты цикла — объединение фаз.
      return sex === 'female' ? femalePhaseRefs('E2', cycle) : null;
    // Женские половины гормонов, которых в резолвере нет. Мужские числа таблицы
    // (TT 10–35 нмоль/л, ЛГ 1.5–9.3, ФСГ 1.4–18.1) у женщины означали бы, что
    // вирилизация (TT 5) — «норма», а подавление оси (ЛГ 0.5) — тем более.
    case 'Тестостерон':
      return sex === 'female'
        ? { refLow: FEMALE_HORMONE_BANDS.TT.range.low, refHigh: FEMALE_HORMONE_BANDS.TT.range.high }
        : null;
    case 'ЛГ':
      return sex === 'female' ? femalePhaseRefs('LH', cycle) : null;
    case 'ФСГ':
      return sex === 'female' ? femalePhaseRefs('FSH', cycle) : null;
    // Мочевая кислота: ♂ 210–420 / ♀ 150–350 (женский протокол) — из резолвера
    // по полу, как и остальные маркеры ниже.
    default: {
      if (!markerCode) return null;
      const n = getLabNorm(markerCode, sex);
      if (!n || !sameUnit(unit ?? '', n.unit)) return null;
      // Проход 168: в каталоге `lln: 0` — это «нижней границы нет» (холестерин,
      // ЛПНП, Д-димер, тропонин, СРБ…), а не норма «от нуля». Отчёт печатал
      // «0–5.2» и терял односторонность строки; ноль в нижнюю границу не отдаём.
      return { refLow: n.lln > 0 ? n.lln : undefined, refHigh: n.uln };
    }
  }
}

/**
 * Норма для строки отчёта (этап E7).
 *
 * Приоритет: границы бланка из дневника (`normSource: blank`, уже в единице
 * записи) → каталог/фазовый коридор (`sexRefs`) → таблица группы (запасной
 * вариант для строк в других единицах). Так отчёт не печатает «выше нормы»
 * по каталогу там, где бланк дал другой интервал.
 */
export function reportRefsForMarker(
  diaryMarker: { normSource?: 'blank' | 'catalog'; lln?: number; uln?: number } | null | undefined,
  catalogRefs: { refLow?: number; refHigh?: number } | null | undefined,
  fallback: { refLow?: number; refHigh?: number },
): { refLow?: number; refHigh?: number } {
  const blankNorm = diaryMarker?.normSource === 'blank';
  return {
    refLow: blankNorm ? diaryMarker?.lln : (catalogRefs?.refLow ?? fallback.refLow),
    refHigh: blankNorm ? diaryMarker?.uln : (catalogRefs?.refHigh ?? fallback.refHigh),
  };
}

function gatherLabs(dateFrom: string, dateTo: string, sex: ReportSex = 'male', cycle: CycleState | null = null): ReportSection {
  const diary = getLabDiary();

  const groups: Array<{ title: string; markers: Array<{ code: string; marker: string; name: string; refLow?: number; refHigh?: number; unit: string }> }> = [
    { title: 'Печень', markers: [
      { code: 'АЛТ', marker: 'ALT', name: 'АЛТ', refLow: 0, refHigh: 40, unit: 'U/L' },
      { code: 'АСТ', marker: 'AST', name: 'АСТ', refLow: 0, refHigh: 40, unit: 'U/L' },
      { code: 'ГГТ', marker: 'GGT', name: 'ГГТ', refLow: 0, refHigh: 60, unit: 'U/L' },
      { code: 'Билирубин общий', marker: 'BIL', name: 'Билирубин общий', refLow: 3, refHigh: 21, unit: 'µmol/L' },
    ]},
    { title: 'Почки', markers: [
      { code: 'Креатинин', marker: 'CREATININE', name: 'Креатинин', refLow: 60, refHigh: 110, unit: 'µmol/L' },
      { code: 'Мочевина', marker: 'UREA', name: 'Мочевина', refLow: 2.5, refHigh: 8.3, unit: 'mmol/L' },
      { code: 'СКФ', marker: 'EGFR', name: 'СКФ (GFR)', refLow: 90, refHigh: 120, unit: 'ml/min' },
    ]},
    { title: 'Липиды', markers: [
      { code: 'Холестерин общий', marker: 'CHOL', name: 'Холестерин общий', refHigh: 5.2, unit: 'mmol/L' },
      { code: 'ЛПНП', marker: 'LDL', name: 'ЛПНП', refLow: 0, refHigh: 3.0, unit: 'mmol/L' },
      { code: 'ЛПВП', marker: 'HDL', name: 'ЛПВП', refLow: 1.0, refHigh: 2.5, unit: 'mmol/L' },
      { code: 'Триглицериды', marker: 'TG', name: 'Триглицериды', refLow: 0.3, refHigh: 1.7, unit: 'mmol/L' },
    ]},
    { title: 'Гормоны', markers: [
      { code: 'Тестостерон', marker: 'TT', name: 'Тестостерон', refLow: 10, refHigh: 35, unit: 'nmol/L' },
      { code: 'Эстрадиол', marker: 'E2', name: 'Эстрадиол', refLow: 40, refHigh: 160, unit: 'pmol/L' },
      { code: 'Пролактин', marker: 'PRL', name: 'Пролактин', refLow: 80, refHigh: 400, unit: 'mIU/L' },
      { code: 'ЛГ', marker: 'LH', name: 'ЛГ', refLow: 1.5, refHigh: 9.3, unit: 'IU/L' },
      { code: 'ФСГ', marker: 'FSH', name: 'ФСГ', refLow: 1.4, refHigh: 18.1, unit: 'IU/L' },
      { code: 'ТТГ', marker: 'TSH', name: 'ТТГ', refLow: 0.4, refHigh: 4.0, unit: 'mIU/L' },
      { code: 'Свободный T4', marker: 'FT4', name: 'Свободный T4', refLow: 10, refHigh: 22, unit: 'pmol/L' },
    ]},
    { title: 'Кровь', markers: [
      { code: 'Гемоглобин', marker: 'HGB', name: 'Гемоглобин', refLow: 120, refHigh: 160, unit: 'g/L' },
      { code: 'Гематокрит', marker: 'HCT', name: 'Гематокрит', refLow: 36, refHigh: 50, unit: '%' },
      { code: 'Лейкоциты', marker: 'WBC', name: 'Лейкоциты', refLow: 4, refHigh: 10, unit: '10⁹/L' },
      { code: 'Тромбоциты', marker: 'PLT', name: 'Тромбоциты', refLow: 150, refHigh: 400, unit: '10⁹/L' },
    ]},
    { title: 'Воспаление', markers: [
      { code: 'СРБ', marker: 'CRP', name: 'СРБ', refLow: 0, refHigh: 5, unit: 'mg/L' },
    ]},
    { title: 'Метаболизм', markers: [
      { code: 'Глюкоза', marker: 'GLU', name: 'Глюкоза', refLow: 3.5, refHigh: 5.5, unit: 'mmol/L' },
      { code: 'Инсулин', marker: 'INS', name: 'Инсулин', refLow: 2.6, refHigh: 24.9, unit: 'mIU/L' },
      { code: 'Мочевая кислота', marker: 'UA', name: 'Мочевая кислота', refLow: 210, refHigh: 420, unit: 'µmol/L' },
    ]},
    { title: 'Электролиты', markers: [
      { code: 'Натрий', marker: 'NA', name: 'Натрий', refLow: 136, refHigh: 145, unit: 'mmol/L' },
      { code: 'Калий', marker: 'K', name: 'Калий', refLow: 3.5, refHigh: 5.1, unit: 'mmol/L' },
      { code: 'Магний', marker: 'MG', name: 'Магний', refLow: 0.66, refHigh: 1.07, unit: 'mmol/L' },
      { code: 'Кальций', marker: 'CA', name: 'Кальций', refLow: 2.1, refHigh: 2.55, unit: 'mmol/L' },
    ]},
    { title: 'Свертываемость', markers: [
      { code: 'Д-Димер', marker: 'D_DIMER', name: 'Д-Димер', refLow: 0, refHigh: 0.5, unit: 'mg/L' },
      { code: 'Фибриноген', marker: 'FIBRINOGEN', name: 'Фибриноген', refLow: 2, refHigh: 4, unit: 'g/L' },
    ]},
  ];

  const metrics: ReportMetric[] = [];

  groups.forEach(group => {
    group.markers.forEach(marker => {
      const hist = getMarkerHistory(diary, marker.code);
      const recent = hist.filter(h => h.date >= dateFrom && h.date <= dateTo);
      const prev = hist.filter(h => h.date < dateFrom).sort((a, b) => b.date.localeCompare(a.date));

      const lastCurrent = recent.length > 0 ? recent[recent.length - 1] : null;
      const lastPrev = prev.length > 0 ? prev[0] : null;
      const current = lastCurrent?.value ?? null;
      const prevVal = lastPrev?.value ?? null;
      // Проход 143: знак границы («>1000») — часть результата, а не украшение.
      // Без него отчёт печатал точное измерение, которого в бланке не было.
      // Разность двух обрезанных чисел тоже не доказана: «>1000 → 800» — это
      // «упало на 200 или меньше», а не «−200», поэтому дельта не считается.
      const bound = lastCurrent?.bound;
      const prevBound = lastPrev?.bound;
      const compared = bound || prevBound
        ? { delta: null, deltaPct: null, trend: 'no_data' as const }
        : computeDelta(prevVal, current);
      // Проход 76/77/165: числа референса — из резолвера по полу, фазе цикла и
      // единице колонки; таблица группы — только запасной вариант для строк,
      // которые записаны в других единицах (TT нмоль/л, E2 пмоль/л).
      const refs = sexRefs(marker.code, sex, cycle, marker.marker, marker.unit);
      // Этап E7: норма бланка (в дневнике помечена `normSource: blank`) главнее
      // каталога и фазового коридора — она уже в единице записи. Иначе отчёт
      // печатал «выше нормы» по каталогу там, где бланк дал другой интервал.
      const picked = reportRefsForMarker(lastCurrent, refs, marker);

      const noteParts: string[] = [];
      if (lastCurrent?.refSource === 'lab_preset') noteParts.push('Норма: пресет лаборатории');
      else if (lastCurrent?.normSource === 'blank') noteParts.push('Норма: бланк');
      if (
        lastCurrent?.rawUnit &&
        lastCurrent?.rawValue !== undefined &&
        lastCurrent.rawUnit.trim().toLowerCase() !== lastCurrent.unit.trim().toLowerCase() &&
        Math.abs(lastCurrent.rawValue - lastCurrent.value) > 0.01
      ) {
        noteParts.push(`На бланке: ${lastCurrent.rawValue} ${lastCurrent.rawUnit}`);
      }

      const m: ReportMetric = {
        label: marker.name, unit: marker.unit, prev: prevVal, current: current ?? 'Нет данных',
        bound, prevBound,
        refLow: picked.refLow,
        refHigh: picked.refHigh,
        delta: compared.delta, deltaPct: compared.deltaPct, trend: compared.trend,
        sparkline: computeSparkline(hist, 'value', dateFrom, dateTo),
        ...(noteParts.length > 0 ? { note: noteParts.join(' · ') } : {}),
      };
      assignStatus(m);
      metrics.push(m);
    });
  });

  return { id: 'labs', title: 'Лаборатории', icon: '🧪', metrics };
}

function gatherRisks(dateFrom: string, dateTo: string): ReportSection {
  const scoreHistory = getScoreHistory();
  const recent = scoreHistory.filter(s => s.date >= dateFrom && s.date <= dateTo);
  const prev = scoreHistory.filter(s => s.date < dateFrom).sort((a, b) => b.date.localeCompare(a.date));

  const latest = recent.length > 0 ? recent[0] : (scoreHistory.length > 0 ? scoreHistory[0] : null);
  const prevScore = prev.length > 0 ? prev[0] : null;

  const metrics: ReportMetric[] = [
    {
      label: 'Общий риск', unit: '', prev: prevScore?.modules?.overall?.overallRaw, current: latest?.modules?.overall?.overallRaw ?? 'Нет данных',
      delta: latest && prevScore ? (latest.modules?.overall?.overallRaw ?? 0) - (prevScore.modules?.overall?.overallRaw ?? 0) : undefined,
      deltaPct: latest && prevScore && prevScore.modules?.overall?.overallRaw ? ((latest.modules?.overall?.overallRaw - prevScore.modules?.overall?.overallRaw) / prevScore.modules?.overall?.overallRaw) * 100 : undefined,
      status: latest && (latest.modules?.overall?.overallRaw ?? 0) > 600 ? 'critical' : latest && (latest.modules?.overall?.overallRaw ?? 0) > 300 ? 'warning' : 'normal',
    },
  ];

  if (latest?.modules) {
    const mods = latest.modules as Record<string, any>;
    Object.keys(mods).forEach(key => {
      if (key === 'overall') return;
      const mod = mods[key];
      if (mod?.overallRaw != null) {
        const prevMod = prevScore?.modules?.[key] as any;
        const { delta, deltaPct } = computeDelta(prevMod?.overallRaw, mod.overallRaw);
        metrics.push({
          label: key, unit: '', current: mod.overallRaw, delta, deltaPct,
          status: mod.overallRaw > 100 ? 'warning' : 'normal',
        });
      }
    });
  }

  return { id: 'risks', title: 'Риски', icon: '⚠️', metrics };
}

async function gatherTraining(dateFrom: string, dateTo: string): Promise<ReportSection> {
  const logs = await strengthDiary.getWorkoutLogs();
  const recent = logs.filter(l => l.date >= dateFrom && l.date <= dateTo);
  const planned = 5;

  const enriched = recent.map(l => ({
    ...l,
    totalVolume: l.exercises.reduce((s, e) => s + (e.totalVolume || 0), 0),
  }));

  const totalVolume = enriched.reduce((sum, l) => sum + l.totalVolume, 0);
  const avgRpe = recent.length > 0 ? recent.reduce((sum, l) => sum + (l.overallRPE || 0), 0) / recent.length : null;
  const avgDuration = recent.length > 0 ? recent.reduce((sum, l) => sum + (l.duration || 0), 0) / recent.length : null;

  const prevLogs = logs.filter(l => l.date < dateFrom).sort((a, b) => b.date.localeCompare(a.date));
  const prevEnriched = prevLogs.slice(0, recent.length).map(l => ({
    ...l,
    totalVolume: l.exercises.reduce((s, e) => s + (e.totalVolume || 0), 0),
  }));
  const prevTotalVolume = prevEnriched.reduce((sum, l) => sum + l.totalVolume, 0);

  const muscleVolume: Record<string, number> = {};
  recent.forEach(l => {
    l.exercises.forEach(ex => {
      const cat = getExerciseById(ex.exerciseId);
      const group = cat?.group || 'other';
      muscleVolume[group] = (muscleVolume[group] || 0) + (ex.totalVolume || 0);
    });
  });

  let prCount = 0;
  const exBestPrev: Record<string, number> = {};
  prevLogs.forEach(l => {
    l.exercises.forEach(ex => {
      if (ex.estimated1RM > 0) {
        const key = ex.exerciseName || ex.exerciseId;
        exBestPrev[key] = Math.max(exBestPrev[key] || 0, ex.estimated1RM);
      }
    });
  });
  recent.forEach(l => {
    l.exercises.forEach(ex => {
      if (ex.estimated1RM > 0) {
        const key = ex.exerciseName || ex.exerciseId;
        if (ex.estimated1RM > (exBestPrev[key] || 0)) prCount++;
      }
    });
  });

  const metrics: ReportMetric[] = [
    { label: 'Сессий', unit: 'шт', prev: planned, current: recent.length, status: recent.length >= planned ? 'normal' : 'warning' },
    { label: 'Adherence', unit: '%', current: planned > 0 ? Math.round((recent.length / planned) * 100) : 0, status: planned > 0 && recent.length >= planned ? 'normal' : 'warning' },
    { label: 'Объём', unit: 'т', prev: prevTotalVolume > 0 ? Number((prevTotalVolume / 1000).toFixed(1)) : undefined,
      current: Number((totalVolume / 1000).toFixed(1)), sparkline: computeSparkline(enriched, 'totalVolume', dateFrom, dateTo) },
    { label: 'Avg RPE', unit: '', prev: avgRpe ? Number(avgRpe.toFixed(1)) : undefined, current: avgRpe ? Number(avgRpe.toFixed(1)) : undefined },
    { label: 'Avg длительность', unit: 'мин', prev: avgDuration ? Math.round(avgDuration) : undefined, current: avgDuration ? Math.round(avgDuration) : undefined },
    { label: 'PR за период', unit: 'шт', current: prCount, status: prCount > 0 ? 'normal' : 'info' },
  ];

  const topMuscles = Object.entries(muscleVolume).sort((a, b) => b[1] - a[1]).slice(0, 6);
  if (topMuscles.length > 0) {
    metrics.push({ label: 'Топ мышцы (объём)', unit: 'кг', current: topMuscles.map(([g, v]) => `${g} ${(v / 1000).toFixed(1)}т`).join(', ') });
  }

  return { id: 'training', title: 'Тренировки', icon: '🏋️', metrics };
}

function gatherNutrition(dateFrom: string, dateTo: string): ReportSection {
  const profile = getProfile();
  const settings = (profile?.settings || {}) as any;
  const nutrition = settings.nutrition || {};
  const dailyMetrics = loadMetrics();
  const recentMetrics = dailyMetrics.filter(m => m.date >= dateFrom && m.date <= dateTo);

  const avgWater = recentMetrics.length > 0 ? recentMetrics.reduce((s, m) => s + (m.waterLiters || 0), 0) / recentMetrics.length : undefined;

  const metrics: ReportMetric[] = [
    { label: 'Средние kcal/день', unit: 'ккал', current: nutrition.manualTargets?.kcal || 'Нет данных' },
    { label: 'Белок', unit: 'г', current: nutrition.manualTargets?.protein },
    { label: 'Жиры', unit: 'г', current: nutrition.manualTargets?.fat },
    { label: 'Углеводы', unit: 'г', current: nutrition.manualTargets?.carbs },
    { label: 'Белок/кг', unit: 'г/кг', current: nutrition.proteinPerKg },
    { label: 'Вода', unit: 'л', current: avgWater ? Number(avgWater.toFixed(1)) : undefined, sparkline: computeSparkline(recentMetrics, 'waterLiters', dateFrom, dateTo) },
    { label: 'Приёмов пищи', unit: 'шт', current: nutrition.mealsPerDay },
  ];

  return { id: 'nutrition', title: 'Питание', icon: '🍽️', metrics };
}

function gatherRecovery(dateFrom: string, dateTo: string): ReportSection {
  const dailyMetrics = loadMetrics();
  const recent = dailyMetrics.filter(m => m.date >= dateFrom && m.date <= dateTo);
  const profile = getProfile();
  const lifestyle = (profile?.settings || {}).lifestyle || {};

  const avgSleep = recent.length > 0 ? recent.reduce((s, m) => s + (m.sleepHours || 0), 0) / recent.length : lifestyle.sleepHours;
  const avgSleepQ = recent.length > 0 ? recent.reduce((s, m) => s + (m.sleepQuality || 0), 0) / recent.length : undefined;
  const avgHrv = recent.length > 0 ? recent.reduce((s, m) => s + (m.hrvMs || 0), 0) / recent.length : lifestyle.morningHRV;
  const avgRestHr = recent.length > 0 ? recent.reduce((s, m) => s + (m.restingHR || 0), 0) / recent.length : lifestyle.restingHR;
  const avgSteps = recent.length > 0 ? recent.reduce((s, m) => s + (m.steps || 0), 0) / recent.length : lifestyle.dailySteps;
  const avgStress = recent.length > 0 ? recent.reduce((s, m) => s + (m.subjectiveStress || 0), 0) / recent.length : lifestyle.stressLevel;

  const metrics: ReportMetric[] = [
    { label: 'Сон', unit: 'ч', prev: lifestyle.sleepHours, current: avgSleep ? Number(avgSleep.toFixed(1)) : undefined, sparkline: computeSparkline(recent, 'sleepHours', dateFrom, dateTo) },
    { label: 'Качество сна', unit: '1-5', current: avgSleepQ ? Number(avgSleepQ.toFixed(1)) : undefined },
    { label: 'HRV', unit: 'мс', prev: lifestyle.morningHRV, current: avgHrv ? Math.round(avgHrv) : undefined, sparkline: computeSparkline(recent, 'hrvMs', dateFrom, dateTo) },
    { label: 'ЧСС покоя', unit: 'bpm', current: avgRestHr ? Math.round(avgRestHr) : undefined, sparkline: computeSparkline(recent, 'restingHR', dateFrom, dateTo) },
    { label: 'Шаги/день', unit: 'шт', current: avgSteps ? Math.round(avgSteps) : undefined, sparkline: computeSparkline(recent, 'steps', dateFrom, dateTo) },
    { label: 'Стресс', unit: '1-10', prev: lifestyle.stressLevel, current: avgStress ? Number(avgStress.toFixed(1)) : undefined, sparkline: computeSparkline(recent, 'subjectiveStress', dateFrom, dateTo) },
  ];

  return { id: 'recovery', title: 'Восстановление', icon: '😴', metrics };
}

function gatherBloodPressure(dateFrom: string, dateTo: string): ReportSection {
  const entries = getBpEntries();
  const recent = entries.filter(e => e.date >= dateFrom && e.date <= dateTo);

  // Утро/вечер — по явному полю timeOfDay, а не по пульсу (пульс не определяет время суток).
  const morning = recent.filter(e => e.timeOfDay === 'morning');
  const evening = recent.filter(e => e.timeOfDay === 'evening');
  const unclassified = recent.filter(e => e.timeOfDay !== 'morning' && e.timeOfDay !== 'evening');
  const allForAvg = [...morning, ...evening, ...unclassified];

  const avgSys = allForAvg.length > 0 ? Math.round(allForAvg.reduce((s, e) => s + e.systolic, 0) / allForAvg.length) : undefined;
  const avgDia = allForAvg.length > 0 ? Math.round(allForAvg.reduce((s, e) => s + e.diastolic, 0) / allForAvg.length) : undefined;
  const avgHr = allForAvg.length > 0 ? Math.round(allForAvg.reduce((s, e) => s + (e.hr || 0), 0) / allForAvg.length) : undefined;
  const avgMorningSys = morning.length > 0 ? Math.round(morning.reduce((s, e) => s + e.systolic, 0) / morning.length) : undefined;
  const avgMorningDia = morning.length > 0 ? Math.round(morning.reduce((s, e) => s + e.diastolic, 0) / morning.length) : undefined;
  const avgEveningSys = evening.length > 0 ? Math.round(evening.reduce((s, e) => s + e.systolic, 0) / evening.length) : undefined;
  const avgEveningDia = evening.length > 0 ? Math.round(evening.reduce((s, e) => s + e.diastolic, 0) / evening.length) : undefined;
  const maxSys = recent.length > 0 ? Math.max(...recent.map(e => e.systolic)) : undefined;
  const maxDia = recent.length > 0 ? Math.max(...recent.map(e => e.diastolic)) : undefined;

  const bpSysStatus = maxSys != null ? (maxSys >= 160 ? 'critical' : maxSys >= 140 ? 'warning' : 'normal') : undefined;
  const bpDiaStatus = maxDia != null ? (maxDia >= 100 ? 'critical' : maxDia >= 90 ? 'warning' : 'normal') : undefined;

  const metrics: ReportMetric[] = [
    { label: 'Все замеры: систолическое', unit: 'мм рт.ст.', current: avgSys ?? 'Нет данных', status: bpSysStatus },
    { label: 'Все замеры: диастолическое', unit: 'мм рт.ст.', current: avgDia ?? 'Нет данных', status: bpDiaStatus },
    { label: 'ЧСС', unit: 'bpm', current: avgHr ?? 'Нет данных' },
  ];

  if (morning.length > 0) {
    metrics.push({ label: 'Утро: систолическое', unit: 'мм рт.ст.', current: avgMorningSys });
    metrics.push({ label: 'Утро: диастолическое', unit: 'мм рт.ст.', current: avgMorningDia });
  }
  if (evening.length > 0) {
    metrics.push({ label: 'Вечер: систолическое', unit: 'мм рт.ст.', current: avgEveningSys });
    metrics.push({ label: 'Вечер: диастолическое', unit: 'мм рт.ст.', current: avgEveningDia });
  }
  metrics.push({ label: 'Макс. систолическое', unit: 'мм рт.ст.', current: maxSys ?? 'Нет данных', status: bpSysStatus });
  metrics.push({ label: 'Макс. диастолическое', unit: 'мм рт.ст.', current: maxDia ?? 'Нет данных', status: bpDiaStatus });
  metrics.push({ label: 'Замеров', unit: 'шт', current: recent.length });

  return { id: 'blood_pressure', title: 'Артериальное давление', icon: '🩸', metrics };
}

function gatherCourse(dateFrom: string, dateTo: string): ReportSection {
  const profile = getProfile();
  const settings = (profile?.settings || {}) as any;
  const pharma = settings.pharma || {};
  const substances = pharma.currentSubstances || [];

  const metrics: ReportMetric[] = [];

  if (pharma.courseStartDate) {
    const diffDays = Math.max(1, daysBetween(pharma.courseStartDate, todayIso()));
    const weekCurrent = Math.floor(diffDays / 7) + 1;
    metrics.push({ label: 'Дата старта', unit: '', current: pharma.courseStartDate });
    metrics.push({ label: 'Текущая неделя', current: weekCurrent, unit: 'нед' });
    metrics.push({ label: 'Фаза', unit: '', current: pharma.phase || 'course' });
    metrics.push({ label: 'Тип курса', unit: '', current: pharma.trainingCycleType || 'mass' });
    metrics.push({ label: 'Длительность', unit: '', current: pharma.trainingCycleWeeks ? `${pharma.trainingCycleWeeks} нед` : '—' });
  }

  if (substances.length > 0) {
    metrics.push({ label: 'Веществ в стеке', current: substances.length, unit: 'шт' });
    const aasCount = substances.filter((s: any) => s.isAAS).length;
    if (aasCount > 0) metrics.push({ label: 'ААС', current: aasCount, unit: 'шт', status: 'warning' });
  }

  return { id: 'course', title: 'Курс', icon: '💉', metrics };
}

function gatherSymptoms(dateFrom: string, dateTo: string): ReportSection {
  const stats = getSymptomDiaryStats();
  const diary = getSymptomDiary();
  const recent = diary.filter(d => d.date >= dateFrom && d.date <= dateTo);

  const recentSymptoms = new Set<string>();
  recent.forEach(d => { if (d.entries) d.entries.forEach((s: any) => recentSymptoms.add(typeof s === 'string' ? s : s.symptomId || '')); });

  const metrics: ReportMetric[] = [
    { label: 'Активные симптомы', unit: 'шт', current: stats.activeSymptoms, status: stats.activeSymptoms > 3 ? 'warning' : 'normal' },
    { label: 'Улучшившиеся', unit: 'шт', current: stats.improving },
    { label: 'Ухудшившиеся', unit: 'шт', current: stats.worsening, status: stats.worsening > 0 ? 'warning' : 'normal' },
    { label: 'Разрешённые', unit: 'шт', current: stats.resolved },
    { label: 'Уникальных за период', unit: 'шт', current: recentSymptoms.size },
  ];

  return { id: 'symptoms', title: 'Симптомы', icon: '📋', metrics };
}

function gatherSupportSchedule(): SupportScheduleSection {
  const profile = getProfile();
  const settings = (profile?.settings || {}) as any;
  const pharma = settings.pharma || {};
  const nutrition = settings.nutrition || {};
  const substances = pharma.currentSubstances || [];

  const planResult: string[] = readJsonSafe('he_support_plan_result', []);
  const riskBridge = readRiskBridge();

  // Латиница из профиля → русская подпись (SupportScreen пишет doseUnit 'mcg'/'IU').
  const UNIT_RU: Record<string, string> = { mg: 'мг', g: 'г', mcg: 'мкг', IU: 'МЕ', 'млрд КОЕ': 'млрд КОЕ' };
  const unitOf = (id: string, raw?: string): string => {
    // Откуда берётся число — такая и единица: `DEFAULT_DOSAGES` и профиль
    // (SupportScreen) хранят НАТУРАЛЬНУЮ единицу: D3 — МЕ, селен — мкг.
    // Поэтому приоритет у `defaultDoseUnit`, а не у `doseUnitLabel`
    // (у D3 он «мкг внутренние» = 40× путаница).
    const natural = defaultDoseUnit(id);
    if (natural !== 'мг') return natural;
    // Сохранённую подпись берём только для мкг/МЕ (кастомные вещества без
    // каталожной единицы). 'g' игнорируем: исторически SupportScreen писал
    // 'g' при doseMg>=5000, НЕ деля значение → «5000 г» вместо 5 г.
    if (raw === 'mcg' || raw === 'IU') return UNIT_RU[raw];
    return natural;
  };

  const course = {
    isActive: !!pharma.courseStartDate,
    startDate: pharma.courseStartDate || '',
    weekCurrent: pharma.courseStartDate ? Math.floor(Math.max(1, daysBetween(pharma.courseStartDate, todayIso())) / 7) + 1 : 0,
    weekTotal: pharma.trainingCycleWeeks || 0,
    phase: pharma.phase || 'course',
    substances: substances.map((s: any) => {
      const sid = s.id || s.substanceId || '';
      return {
        id: sid,
        name: s.name || s.substance || sid,
        // Единица — по веществу: AAS в мг, GH в МЕ, клен/Т3 в мкг.
        doseDisplay: s.doseMg ? `${s.doseMg} ${unitOf(sid, s.doseUnit)}` : s.doseMgWeek ? `${s.doseMgWeek} мг/нед` : '—',
        route: s.route === 'inject' ? 'inject' : 'oral' as const,
        frequency: s.frequency || '1 р/нед',
        startWeek: s.startWeek || 1,
        endWeek: s.endWeek || 16,
        isAAS: s.isAAS || false,
        potencyFactor: s.potencyFactor,
        className: s.className || s.pClass || '',
      };
    }),
  };

  const schedule = {
    morning: [] as SupportScheduleSection['schedule']['morning'],
    afternoon: [] as SupportScheduleSection['schedule']['afternoon'],
    evening: [] as SupportScheduleSection['schedule']['evening'],
  };

  const profileSupps = (nutrition.currentSupplements || []) as any[];
  // `he_support_plan_result` хранит только id: имя и типовую дозу берём из
  // каталога (раньше в отчёт попадали сырые id и «—» вместо дозы).
  const planSupps = planResult.map(id => {
    const def = DEFAULT_DOSAGES[id];
    return {
      id,
      name: supportNameRu(id),
      doseMg: def?.mg || 0,
      unit: unitOf(id),
      source: 'support_plan' as const,
    };
  });
  const suppMap = new Map<string, SupportScheduleSection['supplements'][0]>();
  profileSupps.forEach((s: any) => {
    const id = s.id;
    suppMap.set(id, { id, name: s.name || supportNameRu(id), doseMg: s.doseMg || 0, unit: unitOf(id, s.doseUnit), notes: s.notes, source: 'profile' });
  });
  planSupps.forEach(s => { if (!suppMap.has(s.id)) suppMap.set(s.id, s); });
  const supplements = Array.from(suppMap.values());

  const medications = ((nutrition as any).currentMedications || []).map((m: any) => ({
    id: m.id, name: m.name, doseMg: m.doseMg || 0, unit: m.doseUnit || 'мг',
    frequency: m.frequency || 'daily', notes: m.notes, source: 'profile' as const,
  }));

  const totalSubstances = supplements.length + medications.length + course.substances.length;
  const pillsPerDay = supplements.length + medications.length;

  const monitoring = [
    { marker: 'Липидный профиль', when: course.isActive ? 'Каждые 4 недели на курсе' : 'Каждые 3 мес', targetRange: 'ЛПНП < 3.0 ммоль/л' },
    { marker: 'АЛТ/АСТ/ГГТ', when: course.isActive ? 'Каждые 4 недели' : 'Каждые 6 мес', targetRange: 'АЛТ < 40 U/L (♀ <31)' },
    { marker: 'Гормональный профиль', when: course.isActive ? 'Перед курсом + через 4 нед' : 'Каждые 6 мес', targetRange: 'Т 10-35, E2 40-160 (♀ E2 — по фазе, не подавлять)' },
    { marker: 'Гематокрит', when: course.isActive ? 'Каждые 4 недели' : 'Каждые 6 мес', targetRange: 'HCT < 50% (♀ <48%)' },
    { marker: 'Глюкоза + инсулин', when: 'Каждые 6 недель', targetRange: 'Глюкоза 3.5-5.5' },
    { marker: 'Пролактин', when: course.isActive ? 'Каждые 6 недель' : 'Каждые 12 мес', targetRange: 'Прл 80-400 mIU/L (♀ <800 мМЕ/л)' },
    { marker: 'СКФ + креатинин', when: course.isActive ? 'Каждые 8 недель' : 'Каждые 12 мес', targetRange: 'СКФ > 90 ml/min' },
  ];

  return {
    course, schedule, supplements, medications, monitoring,
    pillBurden: { totalSubstances, pillsPerDay, morning: Math.ceil(pillsPerDay * 0.4), afternoon: Math.ceil(pillsPerDay * 0.3), evening: Math.ceil(pillsPerDay * 0.3), feasibility: pillsPerDay > 10 ? 'Высокая' : pillsPerDay > 5 ? 'Умеренная' : 'Низкая' },
    depletionWarnings: [],
    conflicts: [],
  };
}

function gatherPedRisk(): ReportSection | null {
  const bridge = readRiskBridge();
  if (!bridge) return null;

  const metrics: ReportMetric[] = [
    { label: 'Риск до поддержки', unit: 'баллов', current: bridge.riskBefore,
      status: bridge.riskBefore > 600 ? 'critical' : bridge.riskBefore > 300 ? 'warning' : 'normal' },
    { label: 'Риск после поддержки', unit: 'баллов', current: bridge.riskAfter,
      status: bridge.riskAfter > 400 ? 'critical' : bridge.riskAfter > 200 ? 'warning' : 'normal' },
    { label: 'Эффективность поддержки', unit: '%',
      current: bridge.riskBefore > 0 ? Math.round((1 - bridge.riskAfter / bridge.riskBefore) * 100) : 0,
      status: bridge.riskBefore > 0 && bridge.riskAfter < bridge.riskBefore * 0.5 ? 'normal' : 'warning' },
  ];

  // Честность покрытия: часть веществ поддержки учтена по выведенным из
  // каталога механизмам (q='C', k ≤ 0.12). Подписываем именно «эффективность
  // поддержки», потому что её величину формирует в т.ч. эта оценочная защита.
  if (Array.isArray(bridge.supportDerived) && bridge.supportDerived.length > 0) {
    const eff = metrics.find(m => m.label === 'Эффективность поддержки');
    if (eff) {
      eff.note = `Оценочное покрытие (q=C, механизмы выведены из каталога): ${bridge.supportDerived.join(', ')} — вклад правдоподобен, но не доказан.`;
    }
  }

  if (bridge.systemBreakdown) {
    Object.entries(bridge.systemBreakdown).forEach(([sys, data]) => {
      metrics.push({
        label: sys, unit: 'баллов', current: data.net,
        delta: data.raw - data.net, deltaPct: data.raw > 0 ? ((data.raw - data.net) / data.raw) * 100 : undefined,
        note: `Базовый: ${data.raw}, после поддержки: ${data.net}`,
      });
    });
  }

  // Честность: «Риски»/калькулятор сообщают, что часть препаратов не
  // смоделирована (нет записи в DRUG_DB → вклад 0). Без этой строки отчёт
  // показывал «эффективность поддержки» по заниженному риску.
  if (bridge.riskStatus && bridge.riskStatus !== 'ok') {
    metrics.push({
      label: 'Полнота расчёта риска',
      unit: '',
      current: bridge.riskStatus === 'no_data' ? 'не рассчитан' : 'неполный',
      status: bridge.riskStatus === 'no_data' ? 'critical' : 'warning',
      note: bridge.unmodeledDrugs?.length
        ? `Не смоделированы: ${bridge.unmodeledDrugs.join(', ')} — их вклад принят за 0, риск занижен.`
        : 'Часть препаратов не смоделирована — их вклад принят за 0, риск занижен.',
    });
  }

  if (bridge.subs && bridge.subs.length > 0) {
    metrics.push({ label: 'Активные БАД', unit: 'шт', current: bridge.subs.length });
  }

  return { id: 'ped_risk', title: 'Риск-оценка PED', icon: '🛡️', metrics };
}

function generateRecommendations(sections: ReportSection[], pedRisk: RiskBridgeData | null, sex: ReportSex = 'male'): ReportRecommendation[] {
  const recs: ReportRecommendation[] = [];
  const findMetric = (label: string): ReportMetric | undefined => {
    for (const s of sections) { const m = s.metrics.find(m => m.label === label); if (m) return m; }
    return undefined;
  };
  const numVal = (m: ReportMetric | undefined): number | null => {
    if (!m || m.current == null) return null;
    const v = typeof m.current === 'number' ? m.current : parseFloat(String(m.current));
    return isNaN(v) ? null : v;
  };

  const hct = numVal(findMetric('Гематокрит'));
  // Проход 76: пороги — из `HCT_THRESHOLDS` с полом пациента. Было `>54`/`>50`
  // для всех: женщина с HCT 53 % получала только предупреждение, хотя её порог
  // флеботомии — 52, а 50 % (выше её эритроцитоза 48) вообще не считалось.
  const hctBlock = HCT_THRESHOLDS[sex].block;
  const hctWarn = HCT_THRESHOLDS[sex].erythrocytosis;
  if (hct != null && hct >= hctBlock) recs.push({ section: 'Кровь', priority: 'critical', text: `Гематокрит ${hct}% — полицитемия (порог ${hctBlock}%). Кровопускание (флеботомия 450-500мл). Увеличить потребление воды до 3-4 л/день.` });
  else if (hct != null && hct >= hctWarn) recs.push({ section: 'Кровь', priority: 'warning', text: `Гематокрит ${hct}% — приближается к границе (эритроцитоз от ${hctWarn}%). Контроль каждые 2 недели. Донаторы оксида азота (L-аргинин, чеснок).` });

  const ldl = numVal(findMetric('ЛПНП'));
  if (ldl != null && ldl > 4.9) recs.push({ section: 'Липиды', priority: 'critical', text: `ЛПНП ${ldl} ммоль/л —极高 риск. Статин (аторвастатин 20-40мг). Рассмотреть отмену 17α-алкилированных ААС.` });
  else if (ldl != null && ldl > 3.0) recs.push({ section: 'Липиды', priority: 'warning', text: `ЛПНП ${ldl} ммоль/л — выше целевого. Омега-3 3-4г/день, красный дрожжевой рис, коэнзим Q10.` });

  const hdl = numVal(findMetric('ЛПВП'));
  if (hdl != null && hdl < 1.0) recs.push({ section: 'Липиды', priority: 'warning', text: `ЛПВП ${hdl} ммоль/л — низкий кардиопротекторный эффект. Аэробная нагрузка 150+ мин/нед, омега-3, ниацин.` });

  const tg = numVal(findMetric('Триглицериды'));
  if (tg != null && tg > 2.3) recs.push({ section: 'Липиды', priority: 'warning', text: `Триглицериды ${tg} ммоль/л. Ограничение простых углеводов, омега-3 2-4г/день, контроль алкоголя.` });

  const prolactin = numVal(findMetric('Пролактин'));
  // Проход 76: у женщины норма до 500 мМЕ/л, зелёный бэнд до 800, красный >1500.
  // Прежние 400/600 были мужскими: её нормальный 650 мМЕ/л получал «значительно
  // выше нормы → каберголин + МРТ гипофиза».
  const prlWarn = sex === 'female' ? FEMALE_HORMONE_ULN.PRL.high : 400;
  const prlCritical = sex === 'female' ? FEMALE_HORMONE_ULN.PRL.criticalHigh : 600;
  if (prolactin != null && prolactin > prlCritical) recs.push({ section: 'Гормоны', priority: 'critical', text: `Пролактин ${prolactin} mIU/L — значительно выше нормы. Каберголин 0.5мг 2×/нед + МРТ гипофиза.` });
  else if (prolactin != null && prolactin > prlWarn) recs.push({ section: 'Гормоны', priority: 'warning', text: `Пролактин ${prolactin} mIU/L. Каберголин 0.25мг 2×/нед. Исключить пролактиному.` });

  const alt = numVal(findMetric('АЛТ'));
  const ast = numVal(findMetric('АСТ'));
  // Проход 76: ВГН и 2×ВГН — из резолвера с полом (♂ 40/80, ♀ 31/62). Женщина
  // с АЛТ 70 читала «выше нормы» вместо «гепатотоксичность»: до 80 у неё ещё
  // две ВГН, а порог отмены оралов — 62.
  const altWarn = LFT_ULN.ALT[sex];
  const altCritical = LFT_STAGE_ULN.reduce[sex];
  if (alt != null && alt >= altCritical) recs.push({ section: 'Печень', priority: 'critical', text: `АЛТ ${alt} U/L — гепатотоксичность (≥2×ВГН ${altCritical}). Отмена оральных ААС и гепатотоксичных препаратов. УДХК 300-600мг/день.` });
  else if (alt != null && alt > altWarn) recs.push({ section: 'Печень', priority: 'warning', text: `АЛТ ${alt} U/L — выше нормы (ВГН ${altWarn}). ТUDCA 250-500мг/день, NAC 600-1200мг/день. Контроль через 4 нед.` });
  if (ast != null && alt != null && alt > 0 && ast / alt > 2) recs.push({ section: 'Печень', priority: 'warning', text: `АСТ/АЛТ > 2 — мышечное повреждение или алкоголь. Дифференциальная диагностика.` });

  const gfr = numVal(findMetric('СКФ (GFR)'));
  if (gfr != null && gfr < 45) recs.push({ section: 'Почки', priority: 'critical', text: `СКФ ${gfr} — ХБП 3b-4 ст. Нефролог. Отмена нефротоксичных препаратов. Контроль каждые 4 нед.` });
  else if (gfr != null && gfr < 60) recs.push({ section: 'Почки', priority: 'warning', text: `СКФ ${gfr} — ХБП 3 ст. Ограничение белка до 0.8г/кг, гидратация, контроль креатинина.` });
  else if (gfr != null && gfr < 90) recs.push({ section: 'Почки', priority: 'info', text: `СКФ ${gfr} — нижняя граница нормы. Поддерживать гидратацию 2.5-3 л/день.` });

  const creatinine = numVal(findMetric('Креатинин'));
  // 130 — порог ДЕЙСТВИЯ («значимое повышение»), а не ВГН: норма по полу уже
  // печатается в референсе карточки (♂ ≤110 / ♀ ≤97, проход 76).
  if (creatinine != null && creatinine > 130) recs.push({ section: 'Почки', priority: 'warning', text: `Креатинин ${creatinine} µmol/L — повышен. Может быть следствием креатина/белка. Оценить СКФ.` });

  const glucose = numVal(findMetric('Глюкоза'));
  if (glucose != null && glucose > 6.1) recs.push({ section: 'Метаболизм', priority: 'critical', text: `Глюкоза ${glucose} ммоль/л — гипергликемия. ОГТТ, HbA1c. Метформин 500-1000мг.` });
  else if (glucose != null && glucose > 5.5) recs.push({ section: 'Метаболизм', priority: 'warning', text: `Глюкоза ${glucose} ммоль/л — на границе. Ограничение быстрых углеводов, контроль инсулинорезистентности.` });

  const uric = numVal(findMetric('Мочевая кислота'));
  // Проход 77: ВГН мочевой кислоты половая — ♂ 420 / ♀ 350 (женский протокол).
  // Женщина с 380 мкмоль/л получала «норма» и не видела рекомендации.
  const uricUln = UA_ULN[sex];
  if (uric != null && uric > uricUln) recs.push({ section: 'Метаболизм', priority: 'warning', text: `Мочевая кислота ${uric} µmol/L — гиперурикемия (ВГН ${uricUln}). Ограничение пуринов, гидратация, аллопуринол при подагре.` });

  const tsh = numVal(findMetric('ТТГ'));
  if (tsh != null && tsh > 4.0) recs.push({ section: 'Гормоны', priority: 'warning', text: `ТТГ ${tsh} mIU/L — гипотиреоз. Консультация эндокринолога, Т3/Т4, анти-ТПО/ТГ.` });
  else if (tsh != null && tsh < 0.4) recs.push({ section: 'Гормоны', priority: 'warning', text: `ТТГ ${tsh} mIU/L — гипертиреоз. Консультация эндокринолога, Т3/Т4 свободный.` });

  const hb = numVal(findMetric('Гемоглобин'));
  // Проход 77: порог вязкости половой — ♂ 185 / ♀ 165 (`HGB_THRESHOLDS.block`).
  // Литерал 180 был «средним»: женщина приходила к нему позже своего порога.
  const hbBlock = HGB_THRESHOLDS[sex].block;
  if (hb != null && hb >= hbBlock) recs.push({ section: 'Кровь', priority: 'critical', text: `Гемоглобин ${hb} г/Л — риск тромбоза (порог ${hbBlock}). Флеботомия, антиагреганты (аспирин 75-100мг).` });
  else if (hb != null && hb < 120) recs.push({ section: 'Кровь', priority: 'warning', text: `Гемоглобин ${hb} г/Л — анемия. Ферритин, сывороточное железо, B12/фолат.` });

  const wbc = numVal(findMetric('Лейкоциты'));
  if (wbc != null && wbc > 11) recs.push({ section: 'Кровь', priority: 'warning', text: `Лейкоциты ${wbc} — лейкоцитоз. Исключить инфекцию, стресс, глюкокортикоиды.` });
  else if (wbc != null && wbc < 4) recs.push({ section: 'Кровь', priority: 'warning', text: `Лейкоциты ${wbc} — лейкопения. ГКС-терапия, вирусные инфекции, угнетение костного мозга.` });

  const crp = numVal(findMetric('СРБ'));
  if (crp != null && crp > 10) recs.push({ section: 'Воспаление', priority: 'critical', text: `СРБ ${crp} мг/л — острое воспаление. Исключить инфекцию, аутоиммунные заболевания.` });
  else if (crp != null && crp > 5) recs.push({ section: 'Воспаление', priority: 'warning', text: `СРБ ${crp} мг/л — хроническое воспаление. Омега-3, куркумин, контроль ИМТ и сна.` });

  const na = numVal(findMetric('Натрий'));
  if (na != null && na > 147) recs.push({ section: 'Электролиты', priority: 'warning', text: `Натрий ${na} ммоль/л — гипернатриемия. Увеличить воду, ограничить натрий до 2г/день.` });
  else if (na != null && na < 136) recs.push({ section: 'Электролиты', priority: 'warning', text: `Натрий ${na} ммоль/л — гипонатриемия. Рассмотреть SAID (спиронолактон) при ААС.` });

  const k = numVal(findMetric('Калий'));
  if (k != null && k > POTASSIUM_ACTION.reportFlagHigh) recs.push({ section: 'Электролиты', priority: 'critical', text: `Калий ${k} ммоль/л — гиперкалиемия! Риск аритмии. Контроль ЭКГ, бикарбонат калия.` });
  else if (k != null && k < 3.5) recs.push({ section: 'Электролиты', priority: 'warning', text: `Калий ${k} ммоль/л — гипокалиемия. Калийсберегающие диуретики при ААС, бананы, авокадо.` });

  const mg = numVal(findMetric('Магний'));
  if (mg != null && mg < 0.66) recs.push({ section: 'Электролиты', priority: 'warning', text: `Магний ${mg} ммоль/л — дефицит. Mg-цитрат/глицинат 400-600мг/день перед сном.` });

  const bun = numVal(findMetric('Мочевина'));
  if (bun != null && bun > 10) recs.push({ section: 'Почки', priority: 'warning', text: `Мочевина ${bun} ммоль/л — повышенная. Снизить белок до 1.6г/кг, увеличить гидратацию.` });

  if (pedRisk) {
    if (pedRisk.riskBefore > 600 && pedRisk.riskAfter >= pedRisk.riskBefore * 0.8) {
      recs.push({ section: 'PED', priority: 'critical', text: `Поддержка снижает риск недостаточно (${pedRisk.riskBefore} → ${pedRisk.riskAfter}). Рассмотреть добавки/дозировки.` });
    }
  }

  const symptoms = findMetric('Ухудшившиеся');
  if (symptoms && typeof symptoms.current === 'number' && symptoms.current > 0) {
    recs.push({ section: 'Симптомы', priority: 'warning', text: `Ухудшившихся симптомов: ${symptoms.current}. Обсудить с врачом на следующем приёме.` });
  }

  const bpMaxSys = findMetric('Макс. систолическое');
  if (bpMaxSys && typeof bpMaxSys.current === 'number' && bpMaxSys.current >= 160) {
    recs.push({ section: 'Давление', priority: 'critical', text: `Систолическое давление ${bpMaxSys.current} мм рт.ст. — гипертонический криз. Немедленно: лизиноприл 10-20мг или небиволол 5мг.` });
  } else if (bpMaxSys && typeof bpMaxSys.current === 'number' && bpMaxSys.current >= 140) {
    recs.push({ section: 'Давление', priority: 'warning', text: `Систолическое давление ${bpMaxSys.current} мм рт.ст. — АГ 1 ст. Небиволол 5мг/день, телмисартан 40мг/день.` });
  }

  const adh = findMetric('Adherence');
  if (adh && typeof adh.current === 'number' && adh.current < 60) {
    recs.push({ section: 'Тренировки', priority: 'warning', text: `Adherence ${adh.current}% — пропуск тренировок. Рассмотреть снижение частоты или смену сплита.` });
  }

  if (recs.length === 0) {
    recs.push({ section: 'Общее', priority: 'info', text: 'Все показатели в пределах нормы. Продолжить текущий протокол. Плановые анализы — согласно календарю мониторинга.' });
  }

  return recs;
}

function weekStart(d: Date): Date { const r = new Date(d); r.setDate(r.getDate() - r.getDay() + 1); r.setHours(0, 0, 0, 0); return r; }
function isoDate(d: Date): string { return localIsoDate(d); }

async function gatherMonthlyTrends(dateFrom: string, dateTo: string): Promise<ComprehensiveReport['trends']> {
  const weightLog = getWeightLog();
  const dailyMetrics = loadMetrics();
  const workoutLogs = await strengthDiary.getWorkoutLogs();
  const scoreHistory = getScoreHistory();

  const from = new Date(dateFrom);
  const to = new Date(dateTo);
  const totalDays = Math.max(1, Math.round((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24)));
  const numWeeks = Math.min(4, Math.max(1, Math.ceil(totalDays / 7)));
  const weekLabels = Array.from({ length: numWeeks }, (_, i) => `W${i + 1}`);

  const weekRanges = Array.from({ length: numWeeks }, (_, i) => {
    const ws = new Date(from);
    ws.setDate(ws.getDate() + i * 7);
    const we = new Date(ws);
    we.setDate(we.getDate() + 6);
    return { start: isoDate(ws), end: isoDate(we > to ? to : we) };
  });

  const inRange = (date: string, range: { start: string; end: string }) => date >= range.start && date <= range.end;

  const weightWeekly = weekLabels.map((w, i) => {
    const range = weekRanges[i];
    const inWeek = weightLog.filter(e => inRange(e.date, range));
    return { week: w, kg: inWeek.length > 0 ? inWeek.reduce((s, e) => s + e.weight, 0) / inWeek.length : 0 };
  });

  const hrvWeekly = weekLabels.map((w, i) => {
    const range = weekRanges[i];
    const inWeek = dailyMetrics.filter(m => inRange(m.date, range));
    return { week: w, avg: inWeek.length > 0 ? inWeek.reduce((s, m) => s + (m.hrvMs || 0), 0) / inWeek.length : 0 };
  });

  const enrichedLogs = workoutLogs.map(l => ({ ...l, totalVolume: l.exercises.reduce((s, e) => s + (e.totalVolume || 0), 0) }));
  const volumeWeekly = weekLabels.map((w, i) => {
    const range = weekRanges[i];
    const inWeek = enrichedLogs.filter(l => inRange(l.date, range));
    return { week: w, tonnes: inWeek.length > 0 ? inWeek.reduce((s, l) => s + l.totalVolume, 0) / 1000 : 0 };
  });

  const riskWeekly = weekLabels.map((w, i) => {
    const range = weekRanges[i];
    const inWeek = scoreHistory.filter(s => inRange(s.date, range));
    return { week: w, score: inWeek.length > 0 ? inWeek.reduce((s, sc) => s + (sc.modules?.overall?.overallRaw || 0), 0) / inWeek.length : 0 };
  });

  return { weightWeekly, hrvWeekly, volumeWeekly, riskWeekly };
}

/* ─── Точка входа ─── */

export async function generateComprehensiveReport(input: {
  type: 'weekly' | 'monthly';
  dateFrom?: string;
  dateTo?: string;
}): Promise<ComprehensiveReport> {
  const now = todayIso();
  const dateTo = input.dateTo || now;
  const dateFrom = input.dateFrom || (input.type === 'weekly' ? localIsoDateOffset(-7) : localIsoDateOffset(-30));

  const profile = getProfile();
  const settings = (profile?.settings || {}) as UnifiedSettings;
  const pharma = settings.pharma || {};
  const goals = settings.goals || {};
  const personal = settings.personal || {};
  // Проход 76: пол пациента для референсов и порогов отчёта (женский слой
  // резолвера включается только явно, как и во всех остальных вызовах).
  const sex: ReportSex = (personal as any).sex === 'female' ? 'female' : 'male';
  // Проход 77: фаза цикла на дату отчёта. Дату последней менструации и длину
  // цикла профиль уже хранит (`settings.lifestyle` — те же поля читают
  // кардио-автотюн и пик-неделя). Нет даты — `cycle = null`, и женские гормоны
  // печатаются объединением фаз, как раньше.
  const cycle = cycleState({
    sex,
    lastPeriodStart: settings.lifestyle?.lastPeriodStart,
    cycleLengthDays: settings.lifestyle?.cycleLengthDays,
  }, dateTo);

  const courseWeek = pharma.courseStartDate ? Math.floor(Math.max(1, daysBetween(pharma.courseStartDate, dateTo)) / 7) + 1 : undefined;

  const meta: ReportMeta = {
    type: input.type,
    dateFrom, dateTo,
    generatedAt: new Date().toISOString(),
    userName: profile?.name || 'Пользователь',
    age: personal.age, sex: personal.sex,
    period: (goals.primaryGoal as any) || 'maintenance',
    courseWeek, coursePhase: pharma.phase,
    cyclePhase: cycle ? { label: cycle.label, cycleDay: cycle.cycleDay, cycleLength: cycle.cycleLength } : undefined,
  };

  const sections = await Promise.all([
    gatherAnthropometry(dateFrom, dateTo),
    gatherLabs(dateFrom, dateTo, sex, cycle),
    gatherRisks(dateFrom, dateTo),
    gatherCourse(dateFrom, dateTo),
    gatherTraining(dateFrom, dateTo),
    gatherNutrition(dateFrom, dateTo),
    gatherRecovery(dateFrom, dateTo),
    gatherBloodPressure(dateFrom, dateTo),
    gatherSymptoms(dateFrom, dateTo),
  ]);

  const support = gatherSupportSchedule();
  const pedRiskSection = gatherPedRisk();
  const pedRisk = readRiskBridge();

  if (pedRiskSection) sections.push(pedRiskSection);

  const trends = input.type === 'monthly' ? await gatherMonthlyTrends(dateFrom, dateTo) : undefined;
  const recommendations = generateRecommendations(sections, pedRisk, sex);

  return {
    trends,
    meta,
    sections,
    support,
    userNotes: '',
    recommendations,
    pedRisk: pedRisk || undefined,
    photos: [],
  };
}
