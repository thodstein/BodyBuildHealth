/**
 * strength-sport-limits.ts — изолированные лимиты сессии (не зависит от bb).
 */
export function sessionLimitsFor(
  level: string,
  trainingYears?: number,
  _onCourse?: boolean,
  highVolume?: boolean,
): { maxSets: number; maxExercises: number; perExerciseCap: number } {
  // P0-1 (PED-LAYER §4.3): ПЭД-контекст (onCourse) больше не расширяет лимиты сессии —
  // параметр оставлен для обратной совместимости сигнатуры и игнорируется.
  // P0-1: ПЭД-контекст и ярлык «enhanced» не расширяют лимиты сессии —
  // уровень опыта не даёт «бонуса за фармакологию» (W1A: enhanced = advanced).
  void level;
  void trainingYears;
  let maxSets = 24;
  let maxExercises = 10;
  if (highVolume) {
    maxSets = Math.round(maxSets * 1.2);
    maxExercises = Math.min(20, maxExercises + 2);
  }
  return { maxSets, maxExercises, perExerciseCap: 5 };
}

export function validateSync(plan: any): string[] {
  const errs: string[] = [];
  // Дословный цикл может легально иметь 8-10 сетов (болгарский 8×1, 8×5);
  // предупреждение «> cap 6» на нём было ложной тревогой.
  const faithful = plan?.inputSnapshot?.cycleMode === 'faithful';
  for (const wk of plan.weeksData || [])
    for (const sess of wk.sessions || [])
      for (const ex of sess.exercises || []) {
        if ((ex.workSets?.length || 0) !== ex.sets)
          errs.push(`Нед ${wk.week} ${sess.sessionTag} ${ex.name}: sets ${ex.sets} != workSets ${ex.workSets?.length}`);
        if (!faithful && ex.sets > 6) errs.push(`Нед ${wk.week} ${ex.name}: sets ${ex.sets} > cap 6`);
        if (ex.sets === 0) errs.push(`Нед ${wk.week} ${ex.name}: 0 сетов — упражнение без работы`);
      }
  return errs;
}
