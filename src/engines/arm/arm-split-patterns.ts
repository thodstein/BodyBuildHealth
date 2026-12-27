/**
 * arm-split-patterns.ts — сплиты для армрестлинга/армлифтинга.
 * Зеркало bb-split-patterns.ts, но для арм-сессий.
 */
import type { SplitPattern, ScheduleDay } from '../bb/bb-split-patterns';

export type { SplitPattern, ScheduleDay };

export const ARM_SPLIT_PATTERNS: SplitPattern[] = [
  {
    id: 'arm_2_table_support',
    name: 'Арм 2×/нед — Стол + Поддержка',
    rotationDays: 7,
    sessionsPerRotation: 2,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'TableHeavy' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Support' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['beginner', 'intermediate'],
    description: 'Новичок: стол тяж 1× + поддержка 1×. Tendon-адаптация, 3 мес без 100% спарринга.',
    direction: 'both',
  },
  {
    id: 'arm_3_full',
    name: 'Арм 3×/нед — Фулл-арм',
    rotationDays: 7,
    sessionsPerRotation: 3,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'TableHeavy' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'GripHeavy' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Support' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['beginner', 'intermediate', 'advanced'],
    description: 'Стол + хват + поддержка. 48ч между тяжёлыми.',
    direction: 'both',
  },
  {
    id: 'arm_4_upper_lower',
    name: 'Арм 4×/нед — Стол/Хват/Техника/Поддержка',
    rotationDays: 7,
    sessionsPerRotation: 4,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'TableHeavy' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'GripHeavy' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'TableTech' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Support' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['intermediate', 'advanced'],
    description: 'Классика StrengthLog: 2 стола (тяж+техника) + хват + поддержка. 1–2 дня отдых.',
    direction: 'both',
  },
  {
    id: 'arm_5_specialized',
    name: 'Арм 5×/нед — PRO специализация',
    rotationDays: 7,
    sessionsPerRotation: 5,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'TableHeavy' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Hammer' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'GripHeavy' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'TableTech' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Support' },
      { kind: 'отдых', character: null },
    ],
    level: ['advanced', 'enhanced'],
    description: 'PRO: стол тяж + молот + хват тяж + стол техника + поддержка. Для advanced с хорошей рекавери.',
    direction: 'both',
  },
  {
    id: 'arm_rolling_3_1',
    name: 'Rolling 3/1 (4 дня)',
    rotationDays: 4,
    sessionsPerRotation: 3,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'TableHeavy' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'GripHeavy' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Support' },
      { kind: 'отдых', character: null },
    ],
    level: ['intermediate', 'advanced', 'enhanced'],
    description: '3/1 rolling: стол/хват/поддержка/отдых. Не привязан к неделе, как bb rolling.',
    direction: 'both',
  },
  {
    id: 'grip_3_support',
    name: 'Хват 3× — Поддержка/Щипок/Дробление',
    rotationDays: 7,
    sessionsPerRotation: 3,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'SupportGrip' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'PinchGrip' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'CrushGrip' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['beginner', 'intermediate', 'advanced'],
    description: 'Армлифтинг: поддержка (Rolling Thunder/Axle) + щипок (Saxon/Hub) + дробление (CoC).',
    direction: 'both',
  },
  {
    id: 'grip_4_mixed',
    name: 'Хват 4× — Микс',
    rotationDays: 7,
    sessionsPerRotation: 4,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'SupportGrip' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'PinchGrip' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'SupportGrip' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'CrushGrip' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['intermediate', 'advanced', 'enhanced'],
    description: 'Армлифтинг 4×: поддержка 2× + щипок + дробление. Для соревнований.',
    direction: 'both',
  },
  {
    id: 'hybrid_4_arm_pl',
    name: 'Гибрид 4× — Арм + Поддержка + Ноги',
    rotationDays: 7,
    sessionsPerRotation: 4,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'TableHeavy' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'GripHeavy' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Support' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'LegsCore' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['intermediate', 'advanced'],
    description: 'Гибрид: стол + хват + поддержка + ноги/кор (якорь).',
    direction: 'both',
  },
  {
    id: 'arm_6_pro_table_grip',
    name: 'Арм 6×/нед — PRO стол + хват',
    rotationDays: 7,
    sessionsPerRotation: 6,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'TableHeavy' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'GripHeavy' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'TableTech' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'TablePronation' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'SupportGrip' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Support' },
    ],
    level: ['advanced', 'enhanced'],
    description:
      'PRO 6×/нед: 2 стола тяж (TableHeavy/TablePronation) + техника стола (TableTech) + 2 хвата (GripHeavy/SupportGrip) + поддержка. Только advanced/enhanced с хорошей рекавери — практика, не медицинская норма.',
    direction: 'both',
  },
  {
    id: 'arm_2_maintenance',
    name: 'Арм 2×/нед — Поддержание',
    rotationDays: 7,
    sessionsPerRotation: 2,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'TableHeavy' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Support' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['intermediate', 'advanced', 'enhanced'],
    description:
      'Поддержание 2×/нед: 1 стол тяж + 1 поддержка при нехватке времени. Объём ниже развивающего — практика поддержания, не медицинская норма.',
    direction: 'both',
  },
  {
    id: 'arm_1_travel',
    name: 'Арм 1×/нед — Дорожный/высокая загрузка',
    rotationDays: 7,
    sessionsPerRotation: 1,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'FullArm' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['beginner', 'intermediate', 'advanced', 'enhanced'],
    description:
      '1×/нед: фулл-арм на командировку или высокую загрузку по жизни. Поддержание, не развитие; при возможности вернитесь к 2–3 дням.',
    direction: 'both',
  },
  {
    id: 'arm_3_home_minimal',
    name: 'Арм 3×/нед — Дом/минимум оборудования',
    rotationDays: 7,
    sessionsPerRotation: 3,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'ArmWrestlingBase' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Support' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Hammer' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['beginner', 'intermediate', 'advanced', 'enhanced'],
    description:
      '3×/нед дома с минимумом оборудования (резинки/эспандер): база армрестлинга + поддержка + молот. Стол не требуется — практика, не медицинская норма.',
    direction: 'both',
  },
  {
    id: 'arm_4_women_base',
    name: 'Арм 4×/нед — Женский базовый (стол/хват/поддержка/техника)',
    rotationDays: 7,
    sessionsPerRotation: 4,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'TableHeavy' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'GripHeavy' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Support' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'TableTech' },
    ],
    level: ['beginner', 'intermediate'],
    description:
      'Женский базовый 4×/нед: стол тяж + хват + поддержка + стол-техника. Объём и интенсивность — индивидуально по восстановлению; практика, не медицинская рекомендация.',
    direction: 'both',
  },
  {
    id: 'arm_3_masters40',
    name: 'Арм 3×/нед — 40+ (2 тяжёлых максимум)',
    rotationDays: 7,
    sessionsPerRotation: 3,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'TableHeavy' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Support' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'GripHeavy' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['beginner', 'intermediate'],
    description:
      '40+: не больше 2 тяжёлых сессий (стол + хват) и поддержка, больше дней восстановления. Не медицинская рекомендация — при ограничениях согласуйте нагрузку с врачом.',
    direction: 'both',
  },
  {
    id: 'arm_4_press_triceps',
    name: 'Арм 4×/нед — Press-акцент (боковое/жим)',
    rotationDays: 7,
    sessionsPerRotation: 4,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'SidePress' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Support' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'TableHeavy' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'ArmWrestlingBase' },
    ],
    level: ['intermediate', 'advanced'],
    description:
      'Press-акцент 4×/нед: боковое давление/жим (SidePress + Support) + стол тяж + база армрестлинга. Трицепс работает в press-связке, отдельной мышцы в модели нет — практика, не медицинская норма.',
    direction: 'both',
  },
  {
    id: 'arm_4_toproll_grip',
    name: 'Арм 4×/нед — Toproll/rising/пронация',
    rotationDays: 7,
    sessionsPerRotation: 4,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'TablePronation' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'GripHeavy' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'ArmWrestlingBase' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Support' },
    ],
    level: ['intermediate', 'advanced'],
    description:
      'Toproll-акцент 4×/нед: пронация/стол (TablePronation), хват (GripHeavy), база с rising (ArmWrestlingBase) и поддержка. Под выбранную технику toproll; практика, не медицинская норма.',
    direction: 'both',
  },
  {
    id: 'arm_4_hook_inside',
    name: 'Арм 4×/нед — Hook/cup/тяга на себя',
    rotationDays: 7,
    sessionsPerRotation: 4,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'TableCup' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'BackPress' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'TableSupination' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Hammer' },
    ],
    level: ['intermediate', 'advanced'],
    description:
      'Hook-акцент 4×/нед: cup/кисть (TableCup), тяга на себя (BackPress), супинация (TableSupination) и молот. Под выбранную технику hook; практика, не медицинская норма.',
    direction: 'both',
  },
  {
    id: 'arm_3_armlifting',
    name: 'Арм 3×/нед — Армлифтинг',
    rotationDays: 7,
    sessionsPerRotation: 3,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'SupportGrip' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'PinchGrip' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'ArmLiftingBase' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['beginner', 'intermediate', 'advanced'],
    description:
      'Армлифтинг 3×/нед: поддержка (Rolling Thunder/Axle) + щипок (Saxon/Hub) + общая база хвата. Практика, не медицинская норма.',
    direction: 'both',
  },
  {
    id: 'arm_4_armlifting_hybrid',
    name: 'Арм 4×/нед — Армлифтинг + стол (гибрид)',
    rotationDays: 7,
    sessionsPerRotation: 4,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'SupportGrip' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'TableHeavy' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'PinchGrip' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'HybridArm' },
    ],
    level: ['intermediate', 'advanced'],
    description:
      'Гибрид 4×/нед: армлифтинг (поддержка + щипок) + стол тяж + гибридная сессия (стол/хват/боковое). Совмещение армлифтинга и армрестлинга; практика, не медицинская норма.',
    direction: 'both',
  },
  {
    id: 'arm_3_peaking',
    name: 'Арм 3×/нед — Пик/контест-цикл',
    rotationDays: 7,
    sessionsPerRotation: 3,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'TableHeavy' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'TableTech' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Support' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['advanced', 'enhanced'],
    description:
      'Пик/контест-цикл 3×/нед: стол тяж + техника стола + лёгкая поддержка, меньше объёма. Для advanced/enhanced в подводке; практика, не медицинская гарантия результата.',
    direction: 'both',
  },
];

export function getArmPattern(id: string): SplitPattern | undefined {
  return ARM_SPLIT_PATTERNS.find((p) => p.id === id);
}

export function validateArmSplitPatterns(): string[] {
  const errors: string[] = [];
  for (const p of ARM_SPLIT_PATTERNS) {
    if (p.schedule.length !== p.rotationDays) {
      errors.push(`${p.id}: schedule.length ${p.schedule.length} !== rotationDays ${p.rotationDays}`);
    }
    const training = p.schedule.filter((d) => d.kind === 'тренировка').length;
    if (training !== p.sessionsPerRotation) {
      errors.push(`${p.id}: training ${training} !== sessionsPerRotation ${p.sessionsPerRotation}`);
    }
    if (training === 0) errors.push(`${p.id}: no training days`);
  }
  return errors;
}

try {
  const errs = validateArmSplitPatterns();
  if (errs.length > 0) console.warn(`[arm-split-patterns] Инвариант нарушен:\n` + errs.join('\n'));
} catch {
  /* некритичный guard: проверка инвариантов на импорте не должна ронять загрузку каталога паттернов */
}
