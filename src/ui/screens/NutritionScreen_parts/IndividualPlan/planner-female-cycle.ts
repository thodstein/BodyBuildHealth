/**
 * planner-female-cycle.ts — Женская физиология для планировщика.
 *
 * #1 Менструальный цикл: питание зависит от фазы (follicular/ovulation/
 * luteal/menstrual). Движок собирает фазу, но раньше не использовал её.
 *
 * Физиология (на основе спортивной диетологии для женщин — Stacy Sims,
 * ICMJE,Position stands):
 *   follicular (эстроген ↑, прогестерон ↓): лучшая инсулиночувствительность,
 *       выше толерантность к углеводам, пик силы/интенсивности → ккал basal,
 *       нормальный GI carbs.
 *   ovulation: короткий пик эстрогена → slight kcal+, нормальные carbs.
 *   luteal (прогестерон ↑↑): +100–300 ккал BMR, инсулинорезистентность,
 *       тяги, задержка воды → ниже GI carbs, больше белка/жиров, Mg/B6/
 *       триптофан (настроение/сон), выше Fe-фокус.
 *   menstrual: потеря железа, воспаление, судороги → гемовый Fe + вит C,
 *       противовоспалительные (омега-3, куркумин, имбирь), ниже интенсивность.
 *
 * #2 Кости/кальций: у женщин с низким %жира / аменореей / на определённых
 *    контрацептивах — потеря плотности костей. Ca target 1200–1500 мг,
 *    дробно (≤500 мг за приём для абсорбции), VitD + VitK2.
 */

export type MenstrualPhase = 'none' | 'follicular' | 'ovulation' | 'luteal' | 'menstrual';

export interface MenstrualPhaseNutrition {
  kcalMod: number; // множитель дневной калорийности
  carbMod: number; // множитель углеводов
  carbGiPref: 'low' | 'normal' | 'high'; // предпочтение по GI
  priorityIds: string[]; // prefer-продукты (богатые фокус-нутриентами)
  avoidIds: string[]; // исключить/деприоритизировать
  microFocus: string[]; // фокусные нутриенты (для заметок/предпочтений)
  note: string;
}

export const MENSTRUAL_PHASE_NUTRITION: Record<Exclude<MenstrualPhase, 'none'>, MenstrualPhaseNutrition> = {
  follicular: {
    kcalMod: 1.0,
    carbMod: 1.0,
    carbGiPref: 'normal',
    priorityIds: [
      'chicken_breast',
      'salmon',
      'egg_whole',
      'oats',
      'quinoa',
      'sweet_potato',
      'berries',
      'spinach',
      'almonds',
    ],
    avoidIds: ['french_fries', 'sugar_cookies', 'kfc_wings'],
    microFocus: ['protein', 'Mg', 'Zn'],
    note: '🌸 Фолликулярная фаза: пиковая инсулиночувствительность и сила — нормальные углеводы, можно высокую интенсивность. Белок 2.2–2.5 г/кг.',
  },
  ovulation: {
    kcalMod: 1.03,
    carbMod: 1.05,
    carbGiPref: 'normal',
    priorityIds: ['salmon', 'egg_whole', 'avocado', 'olive_oil', 'spinach', 'berries', 'dark_chocolate'],
    avoidIds: ['french_fries', 'sugar_cookies', 'kfc_wings'],
    microFocus: ['Mg', 'Zn', 'VitE'],
    note: '🌸 Овуляция: кратковременный пик эстрогена — лёгкий профицит, антиоксиданты (VitE, омега-3). Mg/Zn для гормональной оси.',
  },
  luteal: {
    kcalMod: 1.04, // +2–5% RMR (Benton 2020 / McNulty 2020)
    carbMod: 0.85, // ниже углеводы (инсулинорезистентность)
    carbGiPref: 'low', // низкий GI
    priorityIds: [
      'salmon',
      'avocado',
      'olive_oil',
      'almonds',
      'dark_chocolate',
      'turkey_breast',
      'egg_whole',
      'spinach',
      'pumpkin_seeds',
      'flaxseed',
      'fruit_cherry_tart',
      'chickpeas',
      'lentils',
    ],
    avoidIds: ['sugar_cookies', 'bread_white', 'rice_white', 'potato_boiled', 'french_fries', 'coffee_espresso'],
    microFocus: ['Mg', 'B6', 'tryptophan', 'Fe', 'omega3'],
    note: '🌸 Лютеиновая фаза: небольшой рост RMR (+3–5%), инсулинорезистентность → НИЗКИЙ GI углеводов, больше белка/здоровых жиров. Mg (400мг, PMS/судороги), B6, триптофан (настроение/сон, индейка/яйцо), омега-3 (противовоспалительно). Возможны тяги — удовлетворяй через complex carbs/тёмный шоколад, не сахар.',
  },
  menstrual: {
    kcalMod: 0.97,
    carbMod: 0.95,
    carbGiPref: 'low',
    priorityIds: [
      'beef_lean',
      'beef_liver',
      'salmon',
      'spinach',
      'lentils',
      'pumpkin_seeds',
      'orange',
      'kiwi',
      'pepper',
      'turmeric',
      'ginger_root',
      'bone_broth',
      'dark_chocolate',
    ],
    avoidIds: ['french_fries', 'coffee_espresso', 'kfc_wings', 'sugar_cookies'],
    microFocus: ['Fe', 'VitC', 'Mg', 'omega3', 'Ca'],
    note: '🌸 Менструация: потеря железа → гемовый Fe (говядина/печень) + витамин C (цитрус/перец/киви) для абсорбции. Противовоспалительные: омега-3, куркумин, имбирь. Mg от судорог. Ниже интенсивность тренировок. Избегать кофеина/алкоголя.',
  },
};

/** Получить нутрицию по фазе (null если none или при нерегулярном цикле / СПКЯ / КОК). */
export function getMenstrualPhaseNutrition(
  phase: MenstrualPhase,
  opts?: { irregularCycleOrOcp?: boolean },
): MenstrualPhaseNutrition | null {
  if (phase === 'none' || opts?.irregularCycleOrOcp) return null;
  return MENSTRUAL_PHASE_NUTRITION[phase] || null;
}

// ── #2 Кости / кальций ──────────────────────────────────────────────

/**
 * Женский кальциевый таргет: 1000 мг базово, 1200–1500 мг при факторах
 * риска потери костной массы (низкий %жира, аменорея, менопауза).
 *
 * @param sex пол
 * @param bodyFatPct процент жира
 * @param cyclePhase фаза цикла (amenorrhea ~ регулярный menstrual = ок; 'none' у спортсменок может означать аменорею)
 * @param age возраст (менопауза ~ 50+)
 * @param hasAmenorrhea явный флаг аменореи (опционально)
 */
export function getCalciumTarget(
  sex: 'male' | 'female',
  bodyFatPct: number | undefined,
  cyclePhase: MenstrualPhase,
  age: number,
  hasAmenorrhea = false,
): { target: number; boneRisk: boolean; note: string } {
  const base = 1000;
  if (sex !== 'female') return { target: base, boneRisk: false, note: '' };
  const lowBf = bodyFatPct !== undefined && bodyFatPct < 18;
  const menopausal = age >= 50;
  const amenorrhea = hasAmenorrhea;
  const boneRisk = lowBf || menopausal || amenorrhea;
  if (menopausal)
    return {
      target: 1200,
      boneRisk: true,
      note: '🦴 Менопауза: Ca 1200 мг/день (IOM RDA 51+, защита костной массы), VitD 2000–4000 МЕ + K2, силовые тренировки.',
    };
  if (amenorrhea)
    return {
      target: 1500,
      boneRisk: true,
      note: '🦴 Вероятная аменорея (низкий %жира + нет регулярного цикла): Ca 1500 мг, VitD/K2 — риск потери плотности костей.',
    };
  if (lowBf)
    return {
      target: 1200,
      boneRisk: true,
      note: '🦴 Низкий %жира: Ca 1200 мг (риск костной плотности), VitD + K2, отслеживать цикл.',
    };
  return { target: base, boneRisk: false, note: '' };
}

/**
 * Дробление кальция: ≤500 мг за приём для оптимальной абсорбции.
 * Возвращает рекомендацию по распределению.
 */
export function calciumDoseSplitNote(): string {
  return '💊 Кальций: дробите на дозы ≤500 мг (одномоментно усваивается не более ~500 мг). Ca отдельно от железа и кофе/чая (танины/оксалаты блокируют).';
}

// ── #3 Женский тайминг добавок ──────────────────────────────────────

export interface FemaleSupplementRule {
  supplement: string;
  rule: string;
  applies: (cyclePhase: MenstrualPhase) => boolean;
}

export const FEMALE_SUPPLEMENT_RULES: FemaleSupplementRule[] = [
  {
    supplement: 'Железо',
    rule: 'С витамином C (цитрус/перец), ОТДЕЛЬНО от кальция и кофе/чая (интервал 2 ч). Гемовое Fe (мясо/печень) лучше усваивается.',
    applies: () => true,
  },
  {
    supplement: 'Кальций',
    rule: 'Дробно ≤500 мг за приём, с едой. НЕ вместе с железом. Citrate — натощак, carbonate — с едой.',
    applies: () => true,
  },
  {
    supplement: 'Магний',
    rule: '400–600 мг на ночь, особенно в лютеиновой фазе (PMS, судороги, сон). Glycinate — для сна, citrate — при запорах.',
    applies: (p) => p === 'luteal' || p === 'menstrual' || p === 'none',
  },
  {
    supplement: 'B6',
    rule: '5–10 мг в лютеиновой фазе (не превышая безопасный лимит EFSA 12 мг/сут).',
    applies: (p) => p === 'luteal',
  },
  {
    supplement: 'Омега-3',
    rule: '2–3 г EPA+DHA — противовоспалительно, особенно в менструацию/лютеиновую.',
    applies: (p) => p === 'luteal' || p === 'menstrual',
  },
];

/** Получить применимые женские правила добавок по фазе. */
export function getFemaleSupplementRules(cyclePhase: MenstrualPhase): FemaleSupplementRule[] {
  return FEMALE_SUPPLEMENT_RULES.filter((r) => r.applies(cyclePhase));
}

// ── #10 Жизненные этапы / контрацепция ───────────────────────────────
export type LifeStage = 'none' | 'reproductive' | 'pregnancy' | 'lactation' | 'perimenopause' | 'menopause' | 'contraception';

/** Рекомендуемый минимум белка за основной приём с учётом анаболической резистентности в перименопаузе/менопаузе. */
export function perimenopauseProteinFloorG(weightKg?: number, stage?: string): number {
  const isPeriOrMeno = stage === 'perimenopause' || stage === 'menopause';
  const w = Math.max(40, Number(weightKg) || 65);
  return isPeriOrMeno ? Math.max(35, Math.min(45, Math.round(w * 0.55))) : Math.max(20, Math.round(w * 0.3));
}

export function getLifeStageNote(stage: LifeStage): string | null {
  switch (stage) {
    case 'pregnancy':
      return '👶 Беременность: НЕТ сушке и ААС! Цели = поддержание +340 ккал (II триместр; в III нужно +452 — добавьте вручную), белок 1.1 г/кг, фолат 600мкг, Fe 27мг, Ca 1000мг, DHA 200мг, избегать вит A/кафеин/сырые мяса/рыбу с ртутью.';
    case 'lactation':
      return '🤱 Лактация: цели = поддержание +500 ккал, белок 1.3 г/кг, вода +700мл, Ca 1000мг, Fe 9мг, DHA 300мг. Без дефицита — безопасная потеря веса ~0.5кг/нед.';
    case 'perimenopause':
      return '🌿 Перименопауза: повышенный порог лейцина (~35–40 г белка за приём против анаболической резистентности), Ca 1200 мг + VitD + K2, фокус на инсулиночувствительность и силовые.';
    case 'menopause':
      return '🌳 Менопауза: автоматического снижения калорий нет — цели считаются по TDEE; ~35–40 г белка за приём (лейциновый стимул), Ca 1200–1500 мг + VitD 2000–4000 МЕ + K2, силовые тренировки, омега-3, Mg.';
    case 'contraception':
      return '💬 Контрацепция: деплеция B6/фолата/цинка/магния — добавьте B-комплекс, Zn 15мг, Mg 400мг, фолат 400мкг. Возможна задержка жидкости — калий/магний, меньше соли. Толеранс углеводов может снижаться.';
    default:
      return null;
  }
}

// ── #1 RED-S / Energy Availability ──────────────────────────────────
// EA = (энергия на еду − энергия тренировки) / FFM (кг).
// EA < 30 ккал/кг FFM/день → зона риска RED-S (аменорея, кости, метаболизм).
// Особенно критично для женщин-спортсменок.
export interface EnergyAvailabilityResult {
  ea: number; // ккал/кг FFM/день
  exerciseKcal: number;
  status: EAStatus;
  note: string | null;
}

// E4 (Эпик E): ЕДИНАЯ EA-функция — делегирует в planner-ea.engine (раньше две функции
// с расходящимися порогами: reduced <40 здесь vs <45 в движке). Женская специфика —
// только текст заметки; пороги и расчёт — один источник (planner-ea: IOC REDs 2023 с учётом пола).
import { computeEA, type EAStatus } from './planner-ea.engine';

export function computeEnergyAvailability(
  intakeKcal: number,
  weightKg: number,
  lbmKg: number,
  isTrainingDay: boolean,
  trainDurationMin: number,
  trainIntensity: 'low' | 'medium' | 'high',
  sex: 'male' | 'female',
  /** B16: `true`, если % жира пользователь не указывал (LBM — заглушка). */
  bodyFatEstimated = false,
): EnergyAvailabilityResult {
  const r = computeEA({
    intakeKcal,
    weightKg,
    lbmKg,
    isTrainingDay,
    trainDurationMin,
    trainIntensity,
    sex,
    bodyFatEstimated,
  });
  let note: string | null = r.note || null;
  if (r.status === 'severe') {
    note = `⛔ RED-S SEVERE: EA ${r.ea} ккал/кг FFM/день (<20) — критический дефицит. Немедленно ↑ккал +500-700 или ↓EEE. Риск: кости/гормоны/иммунитет/MPS.`;
  } else if (r.status === 'risk') {
    const lowEf =
      sex === 'female'
        ? 'аменорея/потеря костей/метаболическое замедление (RED-S)'
        : 'снижение тестостерона/восстановления/иммунитета';
    note =
      '⚠️ RED-S риск: Energy Availability = ' +
      r.ea +
      ' ккал/кг FFM/день (<30). Дефицит слишком глубокий относительно тренировочной нагрузки — ' +
      lowEf +
      '. Увеличьте ккал на +300-500 или снизьте объём тренировок. Целевой EA: 40-45 (женщины), ≥40 (мужчины).';
  } else if (r.status === 'reduced') {
    note =
      '🟡 EA = ' +
      r.ea +
      ' ккал/кг FFM/день (30-45, сниженная зона). Контролируйте восстановление/цикл/либидо; не задерживайтесь долго.';
  }
  // B16: пометка «оценка по весу» переживает перезапись текста выше.
  if (bodyFatEstimated) {
    const caution = '⚪ EA посчитана по весу: % жира не указан, оценка КОНСЕРВАТИВНАЯ. Укажите % жира для точности.';
    note = note ? `${caution}\n${note}` : caution;
  }
  return { ea: r.ea, exerciseKcal: r.eee, status: r.status, note };
}
