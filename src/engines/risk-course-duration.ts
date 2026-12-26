/**
 * risk-course-duration.ts — длительность курса в неделях по записям курса
 * (Pharma → Курс). Один источник для «Рисков», MDSS и движка механизм-модели.
 *
 * Семантика недель — как у движка (`risk-engine-tz-spec`, `calculateTzSpecRiskTimeline`)
 * и PharmaCourseScreen: недели 1-based; `startWeek` 0/undefined означает первую
 * неделю; `endWeek` включителен. Раньше в «Рисках» стояла формула
 * `endWeek - startWeek` без +1, и курс 1–12 недель показывался как 11 недель
 * (а в движок уходил duration=11).
 */
export interface CourseWeekSpan {
  startWeek?: number | null;
  endWeek?: number | null;
}

/** Первая неделя препарата (0/undefined → 1). */
export function courseStartWeek(startWeek?: number | null): number {
  const n = Number(startWeek);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
}

/** Последняя неделя препарата (undefined/0/нечисло → 12, как в движке). */
export function courseEndWeek(endWeek?: number | null, fallback = 12): number {
  const n = Number(endWeek);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

/** Сколько недель препарат реально активен (включительно). */
export function drugActiveWeeks(startWeek?: number | null, endWeek?: number | null): number {
  const start = courseStartWeek(startWeek);
  const end = Math.max(start, courseEndWeek(endWeek));
  return end - start + 1;
}

/**
 * Длительность курса = общий календарный охват от первой недели первого
 * препарата до последней недели последнего (включительно). Например
 * [{1..8}, {4..12}] → 12 недель, [{4..12}] → 9 недель.
 */
export function courseDurationWeeks(course: readonly CourseWeekSpan[] | null | undefined): number {
  if (!course || course.length === 0) return 0;
  let minStart = Infinity;
  let maxEnd = 0;
  for (const entry of course) {
    const start = courseStartWeek(entry?.startWeek);
    const end = Math.max(start, courseEndWeek(entry?.endWeek));
    if (start < minStart) minStart = start;
    if (end > maxEnd) maxEnd = end;
  }
  return Math.max(1, maxEnd - minStart + 1);
}
