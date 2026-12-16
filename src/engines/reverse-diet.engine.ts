import {
  computeEA,
  minSafeKcalForEA,
  type EAResult,
} from '../ui/screens/NutritionScreen_parts/IndividualPlan/planner-ea.engine';

export type ReverseDietPace = 'conservative' | 'moderate' | 'recovery';

export interface ReverseDietInput {
  currentKcal: number;
  targetMaintenanceKcal: number;
  weightKg: number;
  bodyFatPct?: number;
  sex?: 'male' | 'female';
  pace: ReverseDietPace;
  trainDurationMin?: number;
  trainSessionsPerWeek?: number;
}

export interface ReverseDietWeek {
  week: number;
  kcal: number;
  deltaFromStartKcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  ea: EAResult;
  expectedGlycogenWaterKg: number;
  phaseNote: string;
}

export interface ReverseDietPlan {
  weeks: ReverseDietWeek[];
  totalWeeks: number;
  totalGainKcal: number;
  startingEa: EAResult;
  finalEa: EAResult;
  redsRecoveryNeeded: boolean;
  rationale: string;
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/**
 * Пошаговый протокол обратной диеты (Carbon / Norton / IOC REDs 2023):
 *  - При сниженном EA (<27 М / <30 Ж) и темпе `recovery` Неделя 1 сразу поднимает ккал
 *    до безопасного порога REDs (minSafeKcalForEA), а далее плавно доводит до поддержки.
 *  - Прирост калорий на 70–80% идёт углеводами для восстановления лептина, T3 и гликогена;
 *    сразу оценивается ожидаемый водно-гликогеновый прирост массы (~3 г воды на 1 г гликогена).
 */
export function buildReverseDietPlan(input: ReverseDietInput): ReverseDietPlan {
  const weightKg = clamp(Number(input.weightKg) || 80, 35, 180);
  const sex: 'male' | 'female' = input.sex === 'female' ? 'female' : 'male';
  const defaultBf = sex === 'female' ? 20 : 12;
  const bf =
    typeof input.bodyFatPct === 'number' && Number.isFinite(input.bodyFatPct) && input.bodyFatPct > 3 && input.bodyFatPct < 60
      ? input.bodyFatPct
      : defaultBf;
  const lbmKg = Math.max(25, weightKg * (1 - bf / 100));

  const currentKcal = clamp(Math.round(Number(input.currentKcal) || 1800), 1000, 6000);
  const targetMaintenanceKcal = clamp(
    Math.round(Number(input.targetMaintenanceKcal) || currentKcal + 400),
    currentKcal + 50,
    7000,
  );

  const sessionMin = clamp(Number(input.trainDurationMin) || 60, 0, 180);
  const sessionsPerWeek = clamp(Number(input.trainSessionsPerWeek) || 4, 0, 7);
  const avgDailyTrainMin = (sessionMin * sessionsPerWeek) / 7;

  const evalEa = (kcal: number): EAResult =>
    computeEA({
      intakeKcal: kcal,
      weightKg,
      lbmKg,
      bodyFatPct: bf,
      isTrainingDay: avgDailyTrainMin > 0,
      trainDurationMin: avgDailyTrainMin,
      trainIntensity: 'medium',
      sex,
    });

  const startingEa = evalEa(currentKcal);
  const redsRecoveryNeeded = startingEa.status === 'risk' || startingEa.status === 'severe';

  const weeklyStep = input.pace === 'conservative' ? 75 : input.pace === 'recovery' ? 200 : 125;

  const computeWeekMacros = (kcal: number, weekIndex: number, totalStepsApprox: number) => {
    // Белок держим в целевой зоне ISSN для сохранения мышц (2.0-2.2 г/кг, без выхода за 42% калоража)
    const rawProt = clamp(Math.round(weightKg * 2.1), 85, 250);
    const proteinG = Math.min(rawProt, Math.floor((kcal * 0.42) / 4));

    // Жиры плавно поднимаем от эндокринного минимума (0.7 г/кг) до комфортного уровня (~0.95 г/кг)
    const startFat = Math.max(40, Math.round(weightKg * 0.7));
    const targetFat = Math.max(startFat, Math.min(Math.round(weightKg * 0.95), Math.floor((kcal * 0.3) / 9)));
    const progress = totalStepsApprox > 0 ? clamp(weekIndex / totalStepsApprox, 0, 1) : 1;
    let fatG = Math.round(startFat + (targetFat - startFat) * progress);
    // Оставляем место под углеводы (минимум 80 г), если это физически возможно в бюджете ккал
    const minCarbKcal = Math.min(320, Math.max(0, kcal - proteinG * 4 - 35 * 9));
    if (proteinG * 4 + fatG * 9 + minCarbKcal > kcal) {
      fatG = Math.max(35, Math.floor((kcal - proteinG * 4 - minCarbKcal) / 9));
    }
    const carbsG = Math.max(50, Math.round((kcal - proteinG * 4 - fatG * 9) / 4));
    return { proteinG, fatG, carbsG };
  };

  const baselineMacros = computeWeekMacros(currentKcal, 0, 6);
  const estWeeksRaw = Math.max(1, Math.ceil((targetMaintenanceKcal - currentKcal) / weeklyStep));

  const weeks: ReverseDietWeek[] = [];
  let prevKcal = currentKcal;
  const maxWeeks = 16;

  for (let w = 1; w <= maxWeeks; w++) {
    let nextKcal = Math.min(targetMaintenanceKcal, prevKcal + weeklyStep);
    if (w === 1 && input.pace === 'recovery' && redsRecoveryNeeded) {
      const safeFloor = minSafeKcalForEA(lbmKg, startingEa.eee, sex);
      nextKcal = Math.min(targetMaintenanceKcal, Math.max(nextKcal, safeFloor));
    }

    const ea = evalEa(nextKcal);
    const macros = computeWeekMacros(nextKcal, w, estWeeksRaw);
    const carbsGain = Math.max(0, macros.carbsG - baselineMacros.carbsG);
    const expectedGlycogenWaterKg = Math.round(carbsGain * 0.003 * 10) / 10;

    let phaseNote = 'Плавная адаптация метаболизма и NEAT';
    if (w === 1 && redsRecoveryNeeded && input.pace === 'recovery') {
      phaseNote = 'Экстренный выход из зоны риска REDs (IOC 2023)';
    } else if (nextKcal >= targetMaintenanceKcal) {
      phaseNote = 'Выход на расчётную поддержку (TDEE)';
    } else if (ea.status === 'optimal') {
      phaseNote = 'EA в оптимальной зоне — закрепление отклика';
    }

    weeks.push({
      week: w,
      kcal: nextKcal,
      deltaFromStartKcal: nextKcal - currentKcal,
      proteinG: macros.proteinG,
      fatG: macros.fatG,
      carbsG: macros.carbsG,
      ea,
      expectedGlycogenWaterKg,
      phaseNote,
    });

    prevKcal = nextKcal;
    if (nextKcal >= targetMaintenanceKcal) break;
  }

  const finalEa = weeks[weeks.length - 1]?.ea ?? startingEa;
  const totalGainKcal = Math.max(0, (weeks[weeks.length - 1]?.kcal ?? currentKcal) - currentKcal);

  const paceLabelRu =
    input.pace === 'conservative'
      ? 'консервативный (+75 ккал/нед)'
      : input.pace === 'recovery'
        ? 'восстановительный (+200 ккал/нед)'
        : 'умеренный (+125 ккал/нед)';

  const rationale = redsRecoveryNeeded
    ? `Стартовый EA = ${startingEa.ea} ккал/кг FFM ниже порога REDs. Протокол (${paceLabelRu}) поднимает калораж преимущественно за счёт углеводов и жиров для восстановления лептина, T3 и гормонального фона.`
    : `Протокол (${paceLabelRu}) плавно возвращает +${totalGainKcal} ккал до поддержки за ${weeks.length} нед., минимизируя набор жира при росте тренировочной отдачи.`;

  return {
    weeks,
    totalWeeks: weeks.length,
    totalGainKcal,
    startingEa,
    finalEa,
    redsRecoveryNeeded,
    rationale,
  };
}
