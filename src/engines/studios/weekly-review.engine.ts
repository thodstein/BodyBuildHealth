/**
 * weekly-review.engine.ts — L-P3: недельный разбор «нагрузка ↔ вес ↔ сила».
 *
 * Чистый детерминированный расчёт (без wall-clock и RNG): окно «последние 7 дней»
 * отсчитывается от самой свежей даты в каждой серии, поэтому результат не зависит
 * от текущей даты на устройстве. Отсутствующие данные честно остаются null/«—»,
 * а не подменяются нулями. Числовые пороги зон ACWR — из канонического
 * training-load.engine (подписи/подсказки — ACWR_ZONE_META); пороги «плоского» веса
 * (±0.3 кг за неделю), готовности (70/50) и заметного изменения силы (±2%) — эвристика
 * отображения приложения, не медицинская норма.
 */
import { isIsoDate, shiftIsoDate } from '../../core/local-date';
import { ACWR_ZONE_META, type ACWRZone } from '../pro/training-load.engine';

export interface WeeklyReviewInput {
  acwrRatio: number | null;
  readiness: number | null;
  weightSeries?: { date: string; weightKg: number }[];
  intakeSeries?: { date: string; kcal: number }[];
  proteinSeries?: { date: string; proteinG: number }[];
  strengthDeltas?: { exercise: string; deltaPct: number }[];
}

export interface WeeklyReviewResult {
  hasData: boolean;
  flags: { id: string; text: string; tone: 'ok' | 'warn' | 'danger' | 'info' }[];
  suggestions: { id: string; text: string }[];
  summary: {
    acwr: string;
    readiness: string;
    weightDeltaKg: number | null;
    avgKcal: number | null;
    avgProtein: number | null;
    strengthTop: { exercise: string; deltaPct: number }[];
  };
}

type Flag = WeeklyReviewResult['flags'][number];
type Suggestion = WeeklyReviewResult['suggestions'][number];
type StrengthDelta = { exercise: string; deltaPct: number };
type SeriesPoint = { date: string; value: number };

const WINDOW_DAYS = 7;
const ACWR_UNDER = 0.8;
const ACWR_CAUTION = 1.3;
const ACWR_DANGER = 1.5;
const WEIGHT_FLAT_KG = 0.3;
const STRENGTH_EDGE_PCT = 2;

const round1 = (v: number): number => Math.round(v * 10) / 10;
const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Зона ACWR для недельного разбора; подписи берутся из ACWR_ZONE_META.
 *  Границы: <0.8 недотрен; 0.8–1.3 оптимум; >1.3–<1.5 осторожно; ≥1.5 опасно (постановка L-P3). */
function acwrZoneFor(ratio: number): ACWRZone {
  if (ratio < ACWR_UNDER) return 'undertrained';
  if (ratio <= ACWR_CAUTION) return 'optimal';
  if (ratio < ACWR_DANGER) return 'caution';
  return 'dangerous';
}

/** Валидные точки серии за последние 7 календарных дней относительно её самой свежей даты. */
function last7Window<T extends { date: string }>(
  items: T[] | undefined,
  valueOf: (item: T) => number | null,
): SeriesPoint[] {
  if (!Array.isArray(items)) return [];
  const valid: { point: SeriesPoint; index: number }[] = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item || typeof item !== 'object') continue;
    if (typeof item.date !== 'string' || !isIsoDate(item.date)) continue;
    const value = valueOf(item);
    if (value === null || !Number.isFinite(value)) continue;
    valid.push({ point: { date: item.date, value }, index: i });
  }
  if (valid.length === 0) return [];
  // Детерминированная сортировка: по дате, при равных датах — порядок входа.
  valid.sort((a, b) => {
    if (a.point.date < b.point.date) return -1;
    if (a.point.date > b.point.date) return 1;
    return a.index - b.index;
  });
  const latest = valid[valid.length - 1].point.date;
  const start = shiftIsoDate(latest, -(WINDOW_DAYS - 1));
  return valid.filter((x) => x.point.date >= start && x.point.date <= latest).map((x) => x.point);
}

function average(points: SeriesPoint[]): number | null {
  if (points.length === 0) return null;
  const sum = points.reduce((s, p) => s + p.value, 0);
  return Math.round(sum / points.length);
}

function normalizeStrengthDeltas(items: StrengthDelta[] | undefined): StrengthDelta[] {
  if (!Array.isArray(items)) return [];
  const out: StrengthDelta[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const exercise = typeof item.exercise === 'string' ? item.exercise.trim() : '';
    if (!exercise || !isFiniteNumber(item.deltaPct)) continue;
    out.push({ exercise, deltaPct: round1(item.deltaPct) });
  }
  return out;
}

/** Топ-3 по модулю изменения (сильнейшие сдвиги вверх или вниз), детерминированный tie-break. */
function topStrength(items: StrengthDelta[]): StrengthDelta[] {
  return [...items]
    .sort((a, b) => {
      const absDiff = Math.abs(b.deltaPct) - Math.abs(a.deltaPct);
      if (absDiff !== 0) return absDiff;
      if (b.deltaPct !== a.deltaPct) return b.deltaPct - a.deltaPct;
      if (a.exercise < b.exercise) return -1;
      if (a.exercise > b.exercise) return 1;
      return 0;
    })
    .slice(0, 3);
}

function formatKg(v: number): string {
  const s = v.toFixed(1);
  return v > 0 ? `+${s}` : s;
}

function formatStrengthList(items: StrengthDelta[]): string {
  return items.map((d) => `${d.exercise} ${d.deltaPct > 0 ? '+' : ''}${d.deltaPct.toFixed(1)}%`).join(', ');
}

export function buildWeeklyReview(input: WeeklyReviewInput): WeeklyReviewResult {
  const flags: Flag[] = [];
  const suggestions: Suggestion[] = [];
  const addSuggestion = (id: string, text: string): void => {
    if (!suggestions.some((s) => s.id === id)) suggestions.push({ id, text });
  };

  // ACWR: отрицательные и нечисловые значения — не данные.
  const acwrRatio =
    isFiniteNumber(input.acwrRatio) && input.acwrRatio >= 0 ? Math.round(input.acwrRatio * 100) / 100 : null;

  // Готовность 0–100: отрицательные/нечисловые — не данные, >100 клампится.
  const readinessValue =
    isFiniteNumber(input.readiness) && input.readiness >= 0
      ? Math.max(0, Math.min(100, Math.round(input.readiness)))
      : null;

  const weightPoints = last7Window(input.weightSeries, (item) =>
    isFiniteNumber(item.weightKg) && item.weightKg > 0 ? item.weightKg : null,
  );
  const kcalPoints = last7Window(input.intakeSeries, (item) =>
    isFiniteNumber(item.kcal) && item.kcal >= 0 ? item.kcal : null,
  );
  const proteinPoints = last7Window(input.proteinSeries, (item) =>
    isFiniteNumber(item.proteinG) && item.proteinG >= 0 ? item.proteinG : null,
  );

  const weightDeltaKg =
    weightPoints.length >= 2 ? round1(weightPoints[weightPoints.length - 1].value - weightPoints[0].value) : null;
  const avgKcal = average(kcalPoints);
  const avgProtein = average(proteinPoints);

  const strengthTop = topStrength(normalizeStrengthDeltas(input.strengthDeltas));

  const hasData =
    acwrRatio !== null ||
    readinessValue !== null ||
    weightPoints.length > 0 ||
    kcalPoints.length > 0 ||
    proteinPoints.length > 0 ||
    strengthTop.length > 0;

  if (!hasData) {
    return {
      hasData: false,
      flags: [
        {
          id: 'no_data',
          text: 'Данных за неделю нет — заполните дневник тренировок, питания и замеры веса, тогда появится разбор.',
          tone: 'info',
        },
      ],
      suggestions: [],
      summary: {
        acwr: '—',
        readiness: '—',
        weightDeltaKg: null,
        avgKcal: null,
        avgProtein: null,
        strengthTop: [],
      },
    };
  }

  // 1. Нагрузка (ACWR).
  let acwrText = '—';
  if (acwrRatio !== null) {
    const zone = acwrZoneFor(acwrRatio);
    const meta = ACWR_ZONE_META[zone];
    const ratioText = acwrRatio.toFixed(2);
    acwrText = `${ratioText} (${meta.label})`;
    if (zone === 'dangerous') {
      flags.push({
        id: 'acwr_danger',
        tone: 'danger',
        text: `ACWR ${ratioText} — зона «${meta.label}»: ${meta.hint}.`,
      });
      addSuggestion(
        'acwr_reduce',
        'Снизьте объём на ближайшие тренировки и дождитесь восстановления; решение — по сну, готовности и самочувствию.',
      );
    } else if (zone === 'caution') {
      flags.push({ id: 'acwr_caution', tone: 'warn', text: `ACWR ${ratioText} — зона «${meta.label}»: ${meta.hint}.` });
      addSuggestion('acwr_hold', 'Не добавляйте объём на этой неделе: сначала сон, готовность и самочувствие.');
    } else if (zone === 'undertrained') {
      flags.push({
        id: 'acwr_undertrained',
        tone: 'info',
        text: `ACWR ${ratioText} — нагрузка ниже привычной базы (зона «${meta.label}»). Если это не плановая разгрузка, можно плавно вернуть объём.`,
      });
      addSuggestion('acwr_raise', 'Если это не плановая разгрузка — плавно верните объём к привычному уровню.');
    } else {
      flags.push({
        id: 'acwr_ok',
        tone: 'ok',
        text: `ACWR ${ratioText} — нагрузка в привычном диапазоне («${meta.label}»).`,
      });
    }
  }

  // 2. Готовность.
  let readinessText = '—';
  if (readinessValue !== null) {
    readinessText = `${readinessValue}/100`;
    if (readinessValue >= 70) {
      flags.push({ id: 'readiness_ok', tone: 'ok', text: `Готовность ${readinessValue}/100 — хорошая.` });
    } else if (readinessValue >= 50) {
      flags.push({
        id: 'readiness_mid',
        tone: 'info',
        text: `Готовность ${readinessValue}/100 — средняя: тренируйтесь по самочувствию.`,
      });
    } else {
      flags.push({
        id: 'readiness_low',
        tone: 'warn',
        text: `Готовность ${readinessValue}/100 — низкая: снизьте объём и уделите внимание восстановлению.`,
      });
      addSuggestion(
        'recovery_checkin',
        'Откройте чек-ин «Восстановление»: сон, готовность и разгрузка сейчас важнее объёма.',
      );
    }
  }

  // 3. Вес за 7 дней.
  const weightTrend: 'down' | 'up' | 'flat' | 'unknown' =
    weightDeltaKg === null
      ? 'unknown'
      : weightDeltaKg <= -WEIGHT_FLAT_KG
        ? 'down'
        : weightDeltaKg >= WEIGHT_FLAT_KG
          ? 'up'
          : 'flat';

  if (weightDeltaKg !== null) {
    if (weightTrend === 'down') {
      flags.push({
        id: 'weight_down',
        tone: 'info',
        text: `Вес за 7 дней: ${formatKg(weightDeltaKg)} кг (тренд вниз).`,
      });
    } else if (weightTrend === 'up') {
      flags.push({
        id: 'weight_up',
        tone: 'info',
        text: `Вес за 7 дней: ${formatKg(weightDeltaKg)} кг (тренд вверх).`,
      });
    } else {
      flags.push({
        id: 'weight_flat',
        tone: 'info',
        text: `Вес за 7 дней стабилен (${formatKg(weightDeltaKg)} кг, в пределах ±${WEIGHT_FLAT_KG.toFixed(1)} кг).`,
      });
    }
  }

  // 4. Сила: топ-3 сдвига и связка «сила ↔ вес».
  const strengthFalling = strengthTop.filter((d) => d.deltaPct <= -STRENGTH_EDGE_PCT);
  const strengthRising = strengthTop.filter((d) => d.deltaPct >= STRENGTH_EDGE_PCT);

  if (strengthFalling.length > 0 && weightDeltaKg !== null && weightTrend === 'down') {
    flags.push({
      id: 'strength_on_deficit',
      tone: 'warn',
      text: `Неделя: сила падает на дефиците — ${formatStrengthList(strengthFalling)}; вес ${formatKg(weightDeltaKg)} кг за 7 дней.`,
    });
    addSuggestion(
      'slow_deficit',
      'Замедлите дефицит калорий и откройте чек-ин «Восстановление»: сон, готовность и разгрузка важнее темпа.',
    );
  } else if (strengthFalling.length > 0) {
    flags.push({
      id: 'strength_falling',
      tone: 'warn',
      text: `Сила проседает: ${formatStrengthList(strengthFalling)}. Проверьте сон, готовность и технику.`,
    });
    addSuggestion('strength_checkin', 'Проверьте сон и восстановление: откройте чек-ин «Восстановление».');
  } else if (strengthRising.length > 0 && weightTrend === 'flat') {
    flags.push({
      id: 'recomp_ok',
      tone: 'ok',
      text: `Вес стабилен, сила растёт (${formatStrengthList(strengthRising)}) — хороший признак удержания мышц.`,
    });
  } else if (strengthRising.length > 0) {
    flags.push({ id: 'strength_up', tone: 'ok', text: `Сила растёт: ${formatStrengthList(strengthRising)}.` });
  } else if (strengthTop.length > 0) {
    flags.push({
      id: 'strength_flat',
      tone: 'info',
      text: `Сила за неделю без заметных изменений (порог ±${STRENGTH_EDGE_PCT}%).`,
    });
  }

  // 5. Честные подсказки о нехватке данных (не выдумываем нормы БЖУ).
  if (avgKcal === null || avgProtein === null) {
    addSuggestion('fill_nutrition', 'Заполните дневник питания за 7 дней, чтобы видеть средние ккал и белок.');
  }
  if (weightPoints.length === 1) {
    addSuggestion('more_weights', 'Добавьте ещё один замер веса за неделю, чтобы видеть тренд.');
  }

  return {
    hasData: true,
    flags,
    suggestions,
    summary: {
      acwr: acwrText,
      readiness: readinessText,
      weightDeltaKg,
      avgKcal,
      avgProtein,
      strengthTop,
    },
  };
}
