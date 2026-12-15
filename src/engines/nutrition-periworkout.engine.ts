/**
 * nutrition-periworkout.engine.ts — пери-воркаутное питание (до/во время/после)
 * на основе объёма и длительности тренировочной сессии и массы тела.
 * Цель: углеводы для работоспособности + белок для восстановления + жидкость.
 */
export interface PeriWorkoutInput {
  /** объём сессии, кг·повт (тоннаж) — нагрузочный маркер */
  sessionVolume: number;
  /** длительность, мин */
  durationMin: number;
  /** масса тела, кг */
  bodyWeight: number;
  /** цель (bulk/cut/strength/maintenance/recomp) — влияет на пост-углеводы */
  goal?: string;
  /** Интенсивность сессии; medium сохраняет прежний расчёт. */
  intensity?: 'low' | 'medium' | 'high';
  /** Профиль нагрузки: силовая (по умолч.), выносливость (endurance), гибрид (hybrid). */
  sportMode?: 'strength' | 'endurance' | 'hybrid';
  /** Недели тренировки ЖКТ (gut-training) для высокоуглеводных протоколов 60–120 г/ч. */
  gutTrainingWeeks?: number;
  /** Скорость потоотделения (л/ч) для расчёта натрия во время длительных сессий. */
  sweatRateLPerHr?: number;
  /** Две тренировки в день — быстрый ресинтез гликогена 1.0–1.2 г/кг/ч после сессии. */
  twoADay?: boolean;
  /** Контекст PED из профиля; используется для предупреждений и контроля гликемии. */
  ped?: {
    hasInsulin?: boolean;
    hasGH?: boolean;
    hasIGF?: boolean;
    insulinIU?: number;
    ghIU?: number;
  };
}

export interface PeriWorkoutPlan {
  intensity: 'low' | 'medium' | 'high';
  sportMode: 'strength' | 'endurance' | 'hybrid';
  ped: { insulin: boolean; growthHormone: boolean; igf1: boolean };
  pre: { carbsG: number; timing: string; note: string };
  intra: { carbsGPerH: number; fluidMlPerH: number; carbRatio?: '2:1' | '1:0.8' | 'single'; sodiumMgPerH?: number; note: string };
  post: { carbsG: number; proteinG: number; timing: string; note: string };
  fluidTotalMl: number;
  rationale: string[];
  safetyWarnings: string[];
}

const r = (v: number) => Math.round(v * 10) / 10;

export function computePeriWorkoutNutrition(input: PeriWorkoutInput): PeriWorkoutPlan {
  const bw = Math.max(40, input.bodyWeight || 80);
  const dur = Math.max(20, input.durationMin || 60);
  const vol = Math.max(0, input.sessionVolume || 0);
  const rawGoal = input.goal || 'strength';
  const goal = /cut|fat_loss|cutting|сушк|похуд/i.test(rawGoal) ? 'cut' : /mass|bulk|набор/i.test(rawGoal) ? 'bulk' : rawGoal;
  const intensity = input.intensity || 'medium';
  const intensityScale = intensity === 'high' ? 1.15 : intensity === 'low' ? 0.85 : 1;
  const ped = {
    insulin: input.ped?.hasInsulin === true || (input.ped?.insulinIU ?? 0) > 0,
    growthHormone: input.ped?.hasGH === true || (input.ped?.ghIU ?? 0) > 0,
    igf1: input.ped?.hasIGF === true,
  };

  // интенсивность сессии: шкала по длительности и тоннажу
  const durScale = dur >= 90 ? 1.15 : dur >= 60 ? 1.0 : dur >= 40 ? 0.85 : 0.7;
  const volScale = vol >= 20000 ? 1.1 : vol >= 10000 ? 1.0 : vol >= 3000 ? 0.9 : 0.8;
  const k = durScale * volScale * intensityScale;

  // До: 1-2 г/кг углеводов за 1-3 ч
  const preCarbs = r(bw * 1.5 * k);
  // Во время: 0.7 г/кг/ч для >60мин или тяжёлых; в endurance/hybrid при длит. ≥75 мин — до 60–90–120 г/ч с gut-training
  const sportMode = input.sportMode || 'strength';
  const gutWeeks = Math.max(0, Number(input.gutTrainingWeeks) || 0);
  const sweatRateL = Number(input.sweatRateLPerHr) || 0;
  let intraCarbsPerH = dur >= 60 || vol >= 10000 ? Math.max(30, r(bw * 0.7 * (dur >= 90 ? 1.0 : 0.8))) : 0;
  let carbRatio: '2:1' | '1:0.8' | 'single' = 'single';

  if ((sportMode === 'endurance' || sportMode === 'hybrid') && dur >= 75) {
    const gutCeiling = gutWeeks >= 6 ? 120 : gutWeeks >= 2 ? 90 : 60;
    const baseEnduranceRate =
      intensity === 'high' ? gutCeiling : intensity === 'medium' ? Math.min(90, gutCeiling) : 60;
    intraCarbsPerH = dur >= 150 ? baseEnduranceRate : Math.min(90, Math.max(60, baseEnduranceRate));
    carbRatio = intraCarbsPerH > 90 ? '1:0.8' : intraCarbsPerH >= 60 ? '2:1' : 'single';
  }

  const intraFluidPerH = sweatRateL > 0 ? r(Math.min(1000, Math.max(400, sweatRateL * 800))) : r(500 * (dur >= 75 ? 1.2 : 1.0));
  const sodiumMgPerH = sweatRateL > 0 ? Math.round(sweatRateL * 800) : sportMode === 'endurance' && dur >= 75 ? 500 : undefined;

  // После: углеводы 1-1.2 г/кг (на массе/силе больше; на сушке меньше); при 2 сессиях/день — быстрый ресинтез 1.0–1.2 г/кг/ч
  const postCarbsBase = input.twoADay ? 1.15 : goal === 'cut' ? 0.6 : goal === 'maintenance' ? 0.8 : 1.1;
  const postCarbs = r(bw * postCarbsBase * k);
  const postProtein = r(bw * 0.35);
  // Жидкость: 500 мл до + интра + 1.25× потери после (~150% от интра-часа)
  const intraHours = dur / 60;
  const fluidTotal = r(500 + intraFluidPerH * intraHours + (intraFluidPerH * intraHours) * 1.25);

  const safetyWarnings: string[] = [];
  if (ped.insulin) safetyWarnings.push('Инсулин в профиле: не меняйте углеводы или дозу по этой карточке; контроль глюкозы и схема — только по назначению врача.');
  if (ped.growthHormone || ped.igf1) safetyWarnings.push('ГР/ИФР-1 в профиле: учитывайте гликемию и отёки; не компенсируйте их автоматически дополнительными углеводами.');

  const ratioHint =
    carbRatio === '1:0.8'
      ? ' Соотношение глюкоза:фруктоза 1:0.8 (ко-транспорт SGLT1+GLUT5 для ≥90 г/ч, gut-training).'
      : carbRatio === '2:1'
        ? ' Соотношение глюкоза:фруктоза 2:1 (SGLT1+GLUT5 для 60–90 г/ч).'
        : '';
  const sodiumHint = sodiumMgPerH ? ` Электролиты: ~${sodiumMgPerH} мг Na/ч.` : '';

  const rationale = [
    `Нагрузка: ${dur} мин, тоннаж ${Math.round(vol)} кг·повт (коэф. ${k.toFixed(2)}, режим ${sportMode}).`,
    `Интенсивность: ${intensity === 'high' ? 'высокая' : intensity === 'low' ? 'низкая' : 'средняя'} (множитель ${intensityScale.toFixed(2)}).`,
    `До: ${preCarbs}г углеводов за 1-3 ч (≈1.5 г/кг) — топливо, сохранение гликогена.`,
    intraCarbsPerH > 0
      ? `Во время: ${intraCarbsPerH}г углеводов/ч + ${intraFluidPerH}мл/ч.${ratioHint}${sodiumHint}`
      : `Во время: короткая сессия — достаточно воды.`,
    `После: ${postCarbs}г углеводов + ${postProtein}г белка в течение 2 ч — гликоген${input.twoADay ? ' (ускоренный ресинтез 1.0–1.2 г/кг/ч между двумя тренировками)' : ''} + синтез белка.`,
    `Жидкость за сессию: ~${fluidTotal} мл.`,
    ...safetyWarnings,
  ];

  return {
    intensity,
    sportMode,
    ped: { insulin: ped.insulin, growthHormone: ped.growthHormone, igf1: ped.igf1 },
    pre: { carbsG: preCarbs, timing: '1-3 ч до', note: 'Сложные углеводы (рис, овсянка, pasta) + немного белка.' },
    intra: {
      carbsGPerH: intraCarbsPerH,
      fluidMlPerH: intraFluidPerH,
      carbRatio,
      sodiumMgPerH,
      note:
        intraCarbsPerH > 0
          ? `Изотоник / мальтодекстрин${carbRatio !== 'single' ? ` + фруктоза (${carbRatio})` : ''} + вода.${sodiumHint}`
          : 'Вода по жажде.',
    },
    post: { carbsG: postCarbs, proteinG: postProtein, timing: '0-2 ч после', note: 'Углеводы + быстрый белок (сыворотка) для восстановления.' },
    fluidTotalMl: fluidTotal,
    rationale,
    safetyWarnings,
  };
}
