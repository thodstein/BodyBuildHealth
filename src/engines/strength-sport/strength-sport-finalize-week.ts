/**
 * strength-sport-finalize-week.ts — чистые недельные расчёты финализатора (осевая нагрузка).
 */

export function computeWeeklyAxialLoad(wk: any): { axialSets: number; axialLoad: number } {
  const axialSets = wk.sessions
    .flatMap((s: any) =>
      s.exercises.filter((e: any) =>
        [
          'yoke_walk',
          'frame_carry',
          'conan_wheel',
          'shield_carry',
          'atlas_stone_load',
          'atlas_stone_over_bar',
          'natural_stone_shoulder',
          'sandbag_load',
          'sandbag_over_bar',
          'back_squat',
          'deadlift',
          'car_deadlift_18',
          'car_deadlift_side',
          'truck_pull',
        ].includes(e.id),
      ),
    )
    .reduce((a: number, e: any) => a + e.sets, 0);
  // P2: дифференцированная компрессия — yoke 1.5×, stone 1.3×, squat 1.2×, farmers 1.0× (показывает разницу yoke 350×2 vs farmers 140×6)
  let axialLoad = 0;
  for (const sess of wk.sessions)
    for (const ex of sess.exercises) {
      const w = ex.workSets[0]?.weight || ex.weight || 0;
      const s = ex.sets;
      let k = 1;
      if (['yoke_walk', 'frame_carry', 'conan_wheel'].includes(ex.id)) k = 1.5;
      else if (['atlas_stone_load', 'atlas_stone_over_bar', 'natural_stone_shoulder', 'stone_lift'].includes(ex.id))
        k = 1.3;
      else if (['back_squat', 'front_squat', 'squat'].includes(ex.id)) k = 1.2;
      else if (['farmers_walk_heavy', 'husafell_carry', 'sandbag_carry'].includes(ex.id)) k = 1.0;
      axialLoad += w * s * k;
    }
  axialLoad = Math.round(axialLoad);
  return { axialSets, axialLoad };
}

export function weeklyAxialWarning(params: {
  mode?: string;
  week: number;
  axialSets: number;
  axialLoad: number;
  carryMeters: number;
  stoneLifts: number;
}): string | null {
  const { mode, week, axialSets, axialLoad, carryMeters, stoneLifts } = params;
  if (axialSets >= 12 && (carryMeters > 300 || stoneLifts > 18 || axialLoad > 3500)) {
    // Текст зависит от режима: в ТА-плане не может быть «йока» и «камней»,
    // раньше предупреждение печаталось одной строкой для всех режимов.
    const axWarn =
      mode === 'weightlifting'
        ? `Нед ${week}: осевая нагрузка ${axialSets} сетов (присед/тяга) · load ${axialLoad} — высокая компрессия, добавьте кор 2× и +1 отдых.`
        : `Нед ${week}: осевая ${axialSets} сетов + ${carryMeters}м + ${stoneLifts} камней · load ${axialLoad} (yoke 1.5×) — высокая компрессия, добавьте кор 2× и +1 отдых.`;
    return axWarn;
  }
  return null;
}
