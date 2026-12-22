/**
 * strength-sport-finalize-measure.ts — чистые недельные метрики и таблицы дистанций/ID (вынесено из finalize).
 */
export const CARRY_DIST: Record<string, number> = {
  yoke_walk: 20,
  farmers_walk_heavy: 40,
  frame_carry: 20,
  husafell_carry: 40,
  conan_wheel: 30,
  shield_carry: 20,
  duck_walk: 20,
  truck_pull: 20,
  arm_over_arm: 20,
  zercher_carry: 20,
  sled_push_sprint: 25,
  sled_push: 20,
  tire_flip: 15,
  sandbag_shoulder: 15,
  sandbag_carry: 30,
  sandbag_load: 0,
  sandbag_over_bar: 0,
  keg_toss: 0,
  keg_over_bar: 0,
  car_deadlift_18: 0,
  car_deadlift_side: 0,
};
export const carryIds = [
  'farmers_walk_heavy',
  'yoke_walk',
  'frame_carry',
  'husafell_carry',
  'conan_wheel',
  'shield_carry',
  'duck_walk',
  'truck_pull',
  'arm_over_arm',
  'zercher_carry',
  'sled_push_sprint',
  'tire_flip',
  'sandbag_shoulder',
  'sandbag_carry',
  'sandbag_over_bar',
  'sled_push',
  'sled_drag',
];
// Камни = loading_race (Winwood: загрузка/через планку/на плечо).
// P1: `circus_db_medley` здесь был ошибкой — это overhead-ивент (гантели-лестница,
// жим), он уже считается в liftsOverhead. Двойной счёт завышал «камни» примерно
// на 16 подъёмов и давал ложный перебор MRV каждую неделю.
export const stoneIds = [
  'atlas_stone_load',
  'atlas_stone_over_bar',
  'natural_stone_shoulder',
  'stone_lift',
  'sandbag_shoulder',
  'sandbag_load',
  'sandbag_over_bar',
  'tire_flip',
  'keg_toss',
  'keg_over_bar',
  'keg_load',
];
export const holdIds = ['conan_wheel', 'shield_carry', 'sandbag_carry'];
export const dragIds = ['truck_pull', 'arm_over_arm', 'sled_drag', 'sled_push'];
export const gripIds = [
  'farmers_walk_heavy',
  'yoke_walk',
  'frame_carry',
  'husafell_carry',
  'zercher_carry',
  'sandbag_carry',
  'conan_wheel',
  'shield_carry',
];
// PRO: метрики считаются ПОСЛЕ enforce (раньше warning печатался на значениях
// ДО резки и врал: «385м > MRV 380» при уже разрезанном плане) — метрика и
// подпись теперь описывают один и тот же план.
export const measureWeek = (wk: any) => ({
  liftsSnatch: wk.sessions
    .flatMap((s: any) =>
      s.exercises.filter((e: any) =>
        [
          'snatch',
          'hang_snatch',
          'power_snatch',
          'muscle_snatch',
          'deficit_snatch',
          'block_snatch',
          'pause_snatch',
          'high_hang_snatch',
        ].includes(e.id),
      ),
    )
    .reduce((a: number, e: any) => a + e.workSets.reduce((x: number, s: any) => x + s.reps, 0), 0),
  liftsClean: wk.sessions
    .flatMap((s: any) =>
      s.exercises.filter((e: any) =>
        ['clean_and_jerk', 'hang_clean', 'power_clean', 'muscle_clean', 'push_jerk', 'split_jerk'].includes(e.id),
      ),
    )
    .reduce((a: number, e: any) => a + e.workSets.reduce((x: number, s: any) => x + s.reps, 0), 0),
  liftsSquat: wk.sessions
    .flatMap((s: any) =>
      s.exercises.filter((e: any) =>
        ['back_squat', 'front_squat', 'squat', 'hack_squat', 'front_squat_clean_grip', 'overhead_squat_v2'].includes(
          e.id,
        ),
      ),
    )
    .reduce((a: number, e: any) => a + e.sets, 0),
  liftsPull: wk.sessions
    .flatMap((s: any) =>
      s.exercises.filter((e: any) =>
        ['snatch_pull', 'clean_pull', 'rdl', 'deadlift', 'sumo_dl', 'axle_deadlift'].includes(e.id),
      ),
    )
    .reduce((a: number, e: any) => a + e.sets, 0),
  liftsOverhead: wk.sessions
    .flatMap((s: any) =>
      s.exercises.filter((e: any) =>
        [
          'log_press',
          'axle_press',
          'push_press',
          'ohp',
          'circus_db_press',
          'push_jerk',
          'split_jerk',
          'db_press',
          'bench_bar',
        ].includes(e.id),
      ),
    )
    .reduce((a: number, e: any) => a + e.sets, 0),
  carrySets: wk.sessions
    .flatMap((s: any) => s.exercises.filter((e: any) => carryIds.includes(e.id)))
    .reduce((a: number, e: any) => a + e.sets, 0),
  carryMeters: wk.sessions
    .flatMap((s: any) => s.exercises.filter((e: any) => carryIds.includes(e.id)))
    .reduce((a: number, e: any) => {
      const d = (e.workSets[0] as any)?.distanceM ?? CARRY_DIST[e.id] ?? 20;
      return a + e.sets * d;
    }, 0),
  stoneLifts: wk.sessions
    .flatMap((s: any) => s.exercises.filter((e: any) => stoneIds.includes(e.id)))
    .reduce((a: number, e: any) => a + e.workSets.reduce((x: number, s: any) => x + s.reps, 0), 0),
  holdSets: wk.sessions
    .flatMap((s: any) => s.exercises.filter((e: any) => holdIds.includes(e.id)))
    .reduce((a: number, e: any) => a + e.sets, 0),
  dragMeters: wk.sessions
    .flatMap((s: any) => s.exercises.filter((e: any) => dragIds.includes(e.id)))
    .reduce((a: number, e: any) => {
      const d = (e.workSets[0] as any)?.distanceM ?? 20;
      return a + e.sets * d;
    }, 0),
  gripSets: wk.sessions
    .flatMap((s: any) => s.exercises.filter((e: any) => gripIds.includes(e.id)))
    .reduce((a: number, e: any) => a + e.sets, 0),
});
