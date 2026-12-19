/**
 * diary-training-timeline — распределение белка/ккал дня относительно тренировки.
 *
 * Если у позиции есть валидное время (item.time 'HH:MM'), она относится к
 * «до» или «после» по времени старта тренировки. Если времени нет — по
 * названию приёма («после тренировки» → после, «до тренировки» и остальные
 * → до). lastMealBefore — ближайшее время приёма строго до старта.
 */

export function parseTimeMin(hhmm: unknown): number | null {
  if (typeof hhmm !== 'string') return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min)) return null;
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

function formatTimeMin(totalMin: number): string {
  const h = Math.floor(totalMin / 60);
  const min = totalMin % 60;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export interface TrainingTimeline {
  startTime: string;
  proteinBeforeG: number;
  proteinAfterG: number;
  kcalAfter: number;
  lastMealBefore: string | null;
  hasTimes: boolean;
}

export function computeTrainingTimeline(dayMeals: Record<string, any[]>, startTime: string): TrainingTimeline | null {
  const startMin = parseTimeMin(startTime);
  if (startMin === null) return null;

  let proteinBefore = 0;
  let proteinAfter = 0;
  let kcalAfter = 0;
  let lastBeforeMin: number | null = null;
  let hasTimes = false;

  const meals: Record<string, any[]> = dayMeals && typeof dayMeals === 'object' ? dayMeals : {};
  for (const mealName of Object.keys(meals)) {
    const items = meals[mealName];
    if (!Array.isArray(items)) continue;
    const lower = mealName.toLowerCase();
    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      const p = Number(item.p) || 0;
      const kcal = Number(item.kcal) || 0;
      const tMin = parseTimeMin(item.time);
      if (tMin !== null) {
        hasTimes = true;
        if (tMin < startMin) {
          proteinBefore += p;
          if (lastBeforeMin === null || tMin > lastBeforeMin) lastBeforeMin = tMin;
        } else {
          proteinAfter += p;
          kcalAfter += kcal;
        }
      } else if (lower.includes('после тренировки')) {
        proteinAfter += p;
        kcalAfter += kcal;
      } else {
        // «до тренировки» и все остальные приёмы без времени — «до»
        proteinBefore += p;
      }
    }
  }

  return {
    startTime,
    proteinBeforeG: Math.round(proteinBefore),
    proteinAfterG: Math.round(proteinAfter),
    kcalAfter: Math.round(kcalAfter),
    lastMealBefore: lastBeforeMin === null ? null : formatTimeMin(lastBeforeMin),
    hasTimes,
  };
}
