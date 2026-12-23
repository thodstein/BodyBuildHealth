/**
 * bb-split-patterns.ts — расписание и rolling-микроциклы бодибилдинга (Этап BB3).
 *
 * 1. Rolling-ротации переменной длины (НЕ привязаны к 7-дн неделе):
 *    3/1/3/1 (8дн), 4/1 (5дн), 2/1/2/1 (6дн), 6/1 (7дн), PPLx2-rolling.
 * 2. 7-дневные тяж/памп/отдых РАСПИСАНИЯ: ТПТ-О-ТТП (тяж/памп/тяж/отдых/тяж/тяж/памп) и варианты.
 * Расписание задаёт характер сессии в дне; первичная/добивка — внутри тяж-дня (bb-day-types).
 */

export type SlotKind = 'тренировка' | 'отдых';
export interface ScheduleDay {
  kind: SlotKind;
  character: 'тяж' | 'памп' | 'лёг' | null; // null для отдыха
  sessionTag?: string;                      // Push/Pull/Legs/Upper/Lower/FullBody...
}

export type SplitPatternDirection = 'strength' | 'bodybuilding' | 'both';

export interface SplitPattern {
  id: string;
  name: string;
  rotationDays: number;        // длина ротации
  sessionsPerRotation: number;
  schedule: ScheduleDay[];     // последовательность дней ротации
  level: string[];             // подходящие уровни
  description: string;
  direction?: SplitPatternDirection;
}

export const SPLIT_PATTERNS: SplitPattern[] = [
  {
    id: 'fullbody_3',
    name: 'Фулбоди 3×/нед',
    rotationDays: 7, sessionsPerRotation: 3,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'FullBody' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'FullBody' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'FullBody' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    // Аудит 2026-11: 3-дневный FullBody — единственный полноценный 3-дневный
    // шаблон с ногами; на advanced/enhanced он лучше, чем 2-дневный FullBody
    // или Push/Pull без ног (селектор отдавал их из-за уровня). Объём сессии
    // у advanced/enhanced выше за счёт per-session капов, частота 3×/нед.
    level: ['beginner', 'novice', 'intermediate', 'advanced', 'enhanced'],
    description: 'Все группы 3×/нед. Максимальная частота стимуляции белка, лучший синтез для натуралов. Для advanced/enhanced — компромисс при 3 доступных днях: полное покрытие тела важнее специализации.',
    direction: 'both',
  },
  {
    id: 'upper_lower_4',
    name: 'Верх/Низ 4×/нед',
    rotationDays: 7, sessionsPerRotation: 4,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Upper' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Lower' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Upper' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Lower' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['beginner', 'intermediate', 'advanced'],
    description: 'Верх/Низ 2×/нед; второй верх — памп, низ всегда тяж. Каждая мышца 2×/нед.',
    direction: 'both',
  },
  {
    id: 'ppl_6',
    name: 'PPL 6×/нед',
    rotationDays: 7, sessionsPerRotation: 6,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Push' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Pull' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Legs' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Push' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Pull' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Legs' },
    ],
    level: ['advanced', 'enhanced'],
    description: 'PPL×2; второй Push/Pull — памп, Legs всегда тяж (памп-слот заменён на тяж).',
    direction: 'bodybuilding',
  },
  {
    id: 'rolling_3_1_3_1',
    name: 'Rolling 3/1/3/1 (8 дней)',
    rotationDays: 8, sessionsPerRotation: 6,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Push' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Pull' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Legs' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Push' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Pull' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Legs' },
      { kind: 'отдых', character: null },
    ],
    level: ['advanced', 'enhanced'],
    description: '8-дневная ротация: 3 тяж / отдых / 2 памп+1 тяж-ноги / отдых. Высокая частота.',
    direction: 'bodybuilding',
  },
  {
    id: 'rolling_4_1',
    name: 'Rolling 4/1 (5 дней)',
    rotationDays: 5, sessionsPerRotation: 4,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Push' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Pull' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Legs' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Upper' },
      { kind: 'отдых', character: null },
    ],
    level: ['intermediate', 'advanced', 'enhanced'],
    description: '5-дневная ротация: 3 тяж + 1 памп-верх / отдых. Ноги всегда тяж.',
    direction: 'bodybuilding',
  },
  {
    id: 'tpt_o_ttp',
    name: 'ТПТ-О-ТТП (7 дней)',
    rotationDays: 7, sessionsPerRotation: 6,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Push' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Pull' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Legs' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Push' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Pull' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Push' },
    ],
    level: ['advanced', 'enhanced'],
    description: 'тяж/памп/тяж/отдых/тяж/тяж/памп. Ноги всегда тяж (памп-дни — только верх).',
    direction: 'bodybuilding',
  },
  // ── 4 новых ПРОФ-сплита ──
  {
    id: 'arnold_6',
    name: 'Arnold Split 6×/нед',
    rotationDays: 7, sessionsPerRotation: 6,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'ChestBack' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'ShouldersArms' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Legs' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'ChestBack' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'ShouldersArms' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Legs' },
    ],
    level: ['intermediate', 'advanced', 'enhanced'],
    description: 'Arnold-сплит: грудь+спина → плечи+руки → ноги ×2. Плечи/руки второй раз — памп. Ноги всегда тяж.',
    direction: 'bodybuilding',
  },
  {
    id: 'torso_limb_4',
    name: 'Торс/Конечности 4×/нед',
    rotationDays: 7, sessionsPerRotation: 4,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Torso' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Limbs' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Torso' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Limbs' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['intermediate', 'advanced', 'enhanced'],
    description: 'Торс (грудь+спина+плечи) → Конечности (ноги+руки+икры). Второй проход — памп. Специализация слабых групп.',
    direction: 'bodybuilding',
  },
  {
    id: 'bro_5',
    name: 'Bro Split 5×/нед',
    rotationDays: 7, sessionsPerRotation: 5,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Chest' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Back' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Shoulders' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Arms' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Legs' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['intermediate', 'advanced', 'enhanced'],
    description: 'Классический Bro Split: грудь/спина/плечи/руки/ноги — 5 тренировок, 2 дня отдых. Высокий объём на группу 1×/нед.',
    direction: 'bodybuilding',
  },
  {
    id: 'phul_4',
    name: 'PHUL 4×/нед (Power+Hypertrophy)',
    rotationDays: 7, sessionsPerRotation: 4,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'UpperPower' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'LowerPower' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'UpperHyp' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'LowerHyp' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['intermediate', 'advanced', 'enhanced'],
    description: 'PHUL: верх сила (1-5 повт) + низ сила + верх гипертрофия (8-15) + низ гипертрофия. Баланс силы и массы.',
    direction: 'both',
  },
  // ════════════════════════════════════════════════════════════
  // НОВЫЕ: частотные сплиты 2-3×/нед на группу
  // ════════════════════════════════════════════════════════════
  {
    id: 'fullbody_2',
    name: 'Фулбоди 2×/нед',
    rotationDays: 4, sessionsPerRotation: 2,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'FullBody' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'FullBody' },
      { kind: 'отдых', character: null },
    ],
    level: ['beginner', 'intermediate', 'advanced'],
    description: 'Все группы 2×/нед. 2 тренировки на 4 дня. Оптимальная частота для натуралов и восстановления.',
    direction: 'both',
  },
  {
    id: 'push_pull_2',
    name: 'Push/Pull 4×/нед (каждая мышца 2×)',
    rotationDays: 7, sessionsPerRotation: 4,
    // Аудит-2 (Волна 0): у сплита НЕТ дня ног — финализатор добивает нижнюю
    // часть тела покрывающим проходом (ensureLegsCoverageForUpperOnlySplits):
    // ноги не могут быть нулевыми в бодибилдинг-плане. Раскладка Push/Pull
    // сохранена (селектор «high-объём → короткие дни ≤4 групп»).
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Push' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Pull' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Push' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Pull' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['intermediate', 'advanced', 'enhanced'],
    description: 'Push/Pull 2×/нед: один тяж, один памп; ноги покрываются добором (сплит их не содержит). Сбалансированный объём без перетрена.',
    direction: 'both',
  },
  {
    id: 'upper_lower_3',
    name: 'Верх/Низ 4×/нед (2 тяж + 2 памп)',
    rotationDays: 7, sessionsPerRotation: 4,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Upper' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Lower' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Upper' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Lower' },
      { kind: 'отдых', character: null },
    ],
    level: ['intermediate', 'advanced', 'enhanced'],
    description: 'Верх 1.5×/нед, низ 1.5×/нед — средняя частота с акцентом на восстановление. Подходит под дефицит калорий.',
    direction: 'both',
  },
  {
    id: 'fullbody_4',
    name: 'Фулбоди 4×/нед (продвинутая частота)',
    rotationDays: 7, sessionsPerRotation: 4,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'FullBody' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'FullBody' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'FullBody' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'FullBody' },
      { kind: 'отдых', character: null },
    ],
    level: ['advanced', 'enhanced'],
    description: 'FB 4×/нед: тяж/памп/тяж/памп. Максимальная частота для продвинутых с PED или отличным восстановлением.',
    direction: 'both',
  },
  {
    id: 'pro_8_day',
    name: 'PRO 8-дневный сплит (специализация)',
    rotationDays: 8, sessionsPerRotation: 6,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'LegsBiceps' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Push' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Pull' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Legs' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Push' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Pull' },
      { kind: 'отдых', character: null },
    ],
    level: ['advanced', 'enhanced'],
    description: '8-дн ротация: квадрицепс тяж+бицепс / грудь памп+плечи+трицепс / спина тяж+задняя дельта+трапеции / отдых / ноги тяж (бицепс бедра+ягодицы) / грудь тяж+трицепс / спина памп+бицепс+задняя дельта / отдых. Специализация слабых групп. Только для продвинутых (KMS-MS).',
    direction: 'bodybuilding',
  },
  {
    id: 'glute_focus_4',
    name: 'Glute Focus 4×/нед (женский)',
    rotationDays: 7, sessionsPerRotation: 4,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Glutes' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Upper' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'GlutesHams' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Upper' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['intermediate', 'advanced', 'enhanced'],
    description: 'Женский сплит с приоритетом ягодичных: 2 тяж-дня Glutes (hip-thrust, back squat, B-stance hip-thrust) + 1 GlutesHams (RDL, hip-thrust, glute kickback) + 2 Upper (горизонтальная тяга, жим, плечи). Минимум 2×/нед ягодичные для гипертрофии.',
    direction: 'bodybuilding',
  },
  // ════════════════════════════════════════════════════════════
  // NEW 2024: 8 additional split patterns (higher/lowet frequency)
  // ════════════════════════════════════════════════════════════
  {
    id: 'upper_lower_5',
    name: 'Верх/Низ 5×/нед',
    rotationDays: 7, sessionsPerRotation: 5,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Upper' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Lower' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Upper' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Lower' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Upper' },
      { kind: 'отдых', character: null },
    ],
    level: ['advanced', 'enhanced'],
    description: 'Верх/Низ 5×/нед: верх 3×, низ 2×. Максимальная частота для верхней части тела.',
    direction: 'both',
  },
  {
    id: 'fullbody_5',
    name: 'Фулбоди 5×/нед',
    rotationDays: 7, sessionsPerRotation: 5,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'FullBody' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'FullBody' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'FullBody' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'FullBody' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'FullBody' },
      { kind: 'отдых', character: null },
    ],
    level: ['advanced', 'enhanced'],
    description: 'Fullbody 5×/нед: 3 тяж + 2 памп. Только для продвинутых с PED или отличным восстановлением.',
    direction: 'both',
  },
  {
    id: 'upper_lower_6',
    name: 'Верх/Низ 6×/нед',
    rotationDays: 7, sessionsPerRotation: 6,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Upper' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Lower' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Upper' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Lower' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Upper' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Lower' },
    ],
    level: ['enhanced'],
    description: 'Верх/Низ 6×/нед: 3× верх, 3× низ. Только для enhanced на PED.',
    direction: 'both',
  },
  {
    id: 'ppl_3',
    name: 'PPL 3×/нед (полный цикл)',
    rotationDays: 7, sessionsPerRotation: 3,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Push' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Pull' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Legs' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['beginner', 'intermediate'],
    description: 'PPL 3×/нед: каждая группа 1×/нед. Простой сплит для начинающих.',
    direction: 'both',
  },
  {
    id: 'bro_6',
    name: 'Bro Split 6×/нед',
    rotationDays: 7, sessionsPerRotation: 6,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Chest' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Back' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Shoulders' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Arms' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Legs' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Chest' },
      { kind: 'отдых', character: null },
    ],
    level: ['intermediate', 'advanced', 'enhanced'],
    description: 'Bro Split 6×/нед: каждая группа 1×/нед + второй день груди. Высокий объём на грудь.',
    direction: 'bodybuilding',
  },
  {
    id: 'ppl_rest_ppl',
    name: 'PPL×2 6×/нед (отдых посередине)',
    rotationDays: 7, sessionsPerRotation: 6,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Push' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Pull' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Legs' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Push' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Pull' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Legs' },
    ],
    level: ['advanced', 'enhanced'],
    description: 'PPL×2 с отдыхом посередине. Каждая группа 2×/нед с 3-дневным перерывом.',
    direction: 'bodybuilding',
  },
  {
    id: 'upper_lower_rest_3',
    name: 'Верх/Низ 3×/нед (отдых после каждой)',
    rotationDays: 7, sessionsPerRotation: 3,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Upper' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Lower' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Upper' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['beginner', 'intermediate'],
    description: 'Верх/Низ 3×/нед: отдых после каждой тренировки. Полное восстановление.',
    direction: 'both',
  },
  {
    id: 'push_pull_legs_4',
    name: 'Push/Pull/Legs 4×/нед',
    rotationDays: 7, sessionsPerRotation: 4,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Push' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Pull' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Legs' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Push' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['intermediate', 'advanced', 'enhanced'],
    description: 'PPL 4×/нед: Push 2×, Pull 1×, Legs 1×. Акцент на жимовые мышцы.',
    direction: 'bodybuilding',
  },
  // ════════════════════════════════════════════════════════════
  // D1: Female glute specialization 5×/нед — dedicated split for
  // female trainees prioritizing glute hypertrophy.
  // 3 glute-focused sessions (2 тяж + 1 памп) + 2 upper body sessions.
  // Glutes hit 3×/нед (evidence: Schoenfeld 2016 — 2-3×/нед optimal).
  // ════════════════════════════════════════════════════════════
  {
    // Аудит женского слоя (2026-11): женских сплитов на 3 дня не было —
    // женскому профилю рекомендовался fullbody_3. Тот же glute-приоритет:
    // 2 glute-сессии/нед (Glutes тяж + Lower со glute-приоритетом) —
    // 2×/нед достаточно для роста (Schoenfeld 2016: доза-ответ по частоте).
    id: 'female_glute_3',
    name: 'Женский Glute Focus 3×/нед',
    rotationDays: 7, sessionsPerRotation: 3,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Glutes' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Upper' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Lower' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['beginner', 'intermediate', 'advanced', 'enhanced'],
    description: 'Женский сплит 3×/нед: Glutes (тяж) + Upper + Lower (ягодицы в двух сессиях, 2×/нед). Компактный вариант для 3 доступных дней — задняя цепь (glutes/hams) получает +20% объёма, кондиционирование — через Lower (quads/calves). Для новичка — рабочая частота без перегрузки (Helms 2022, Schoenfeld 2016).',
    direction: 'bodybuilding',
  },
  {
    id: 'female_glute_5',
    name: 'Женский Glute Focus 5×/нед',
    rotationDays: 7, sessionsPerRotation: 5,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Glutes' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Upper' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'GlutesHams' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Glutes' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Pull' },
      { kind: 'отдых', character: null },
    ],
    level: ['intermediate', 'advanced', 'enhanced'],
    description: 'Женский сплит 5×/нед с приоритетом ягодичных: 3 glute-сессии (2 тяж + 1 памп) + Upper (push) + Pull. Ягодичные 3×/нед (Schoenfeld 2016). Аудит Sep 2026: вторая верхняя сессия Pull-доминанта — back ≥ chest weekly (женский physique: спина ключева, баланс 2 push-стека грудь 16 vs спина 8).',
    direction: 'bodybuilding',
  },
  {
    // Аудит женского слоя (2026-11): 6-дневный женский glute-сплит —
    // female_glute_5 + третья верхняя сессия (Push памп): ягодицы 3×/нед,
    // верх 2×/нед на группу (Upper тяж + Pull/Push памп), дни ≤4 групп —
    // при высоком объёме сессия остаётся реалистичной. quads добираются
    // quads-гарантией финализатора (как в female_glute_5).
    id: 'female_glute_6',
    name: 'Женский Glute Focus 6×/нед',
    rotationDays: 7, sessionsPerRotation: 6,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Glutes' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Upper' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'GlutesHams' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Glutes' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Pull' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Push' },
    ],
    level: ['intermediate', 'advanced', 'enhanced'],
    description: 'Женский сплит 6×/нед: 3 glute-сессии (2 тяж + 1 памп) + Upper/Pull/Push. Ягодичные 3×/нед (Schoenfeld 2016), верх 2×/нед на группу, свип-силуэт (дельты+спина ширина) — для продвинутого женского профиля с 6 доступными днями.',
    direction: 'bodybuilding',
  },
  {
    id: 'female_lower_upper_4',
    name: 'Женский Низ+Верх 4×/нед',
    rotationDays: 7, sessionsPerRotation: 4,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Glutes' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Upper' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'GlutesHams' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Lower' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['beginner', 'intermediate', 'advanced', 'enhanced'],
    description: 'Женский низ-доминантный сплит 4×/нед: 2 glute-сессии (Glutes + GlutesHams) + Lower (памп ягодицы/квадры) + Upper для баланса. Ягодичные 3×/нед, база и акцент на нижнюю часть (Schoenfeld 2016, Kassiano 2024).',
    direction: 'bodybuilding',
  },
  {
    id: 'female_bikini_5',
    name: 'Женский Bikini 5×/нед',
    rotationDays: 7, sessionsPerRotation: 5,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'ShouldersArms' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Glutes' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Pull' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'GlutesHams' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Legs' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['intermediate', 'advanced', 'enhanced'],
    description: 'Bikini-пропорции 5×/нед: плечи+руки, ягодицы 3×/нед (Glutes/GlutesHams/Legs), спина-ширина (Pull), квадры (Legs). Свип-силуэт: дельты+спина ширина вверху, ягодицы+квадры внизу (IFBB Bikini-критерии, Schoenfeld 2016).',
    direction: 'bodybuilding',
  },
  {
    id: 'female_wellness_5',
    name: 'Женский Wellness 5×/нед',
    rotationDays: 7, sessionsPerRotation: 5,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Legs' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Glutes' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Upper' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'GlutesHams' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'Lower' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['intermediate', 'advanced', 'enhanced'],
    description: 'Wellness-низ-доминанта 5×/нед: 4 сессии низа (Legs/Glutes/GlutesHams/Lower) + 1 Upper. Акцент квадры+ягодицы+хамсы с сохранением баланса верх (IFBB Wellness-критерии, Plotkin 2023).',
    direction: 'bodybuilding',
  },
  {
    id: 'female_upper_glute_4',
    name: 'Женский Верх+Ягодицы 4×/нед',
    rotationDays: 7, sessionsPerRotation: 4,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Upper' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Glutes' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'Pull' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'GlutesHams' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['beginner', 'intermediate', 'advanced', 'enhanced'],
    description: 'Компактный женский сплит 4×/нед: верх + ягодицы 2×/нед (Glutes + GlutesHams памп) + Pull. Для занятых — мало дней, но акцент на ягодицы и плечи-ширину (Schoenfeld 2016).',
    direction: 'bodybuilding',
  },
];

export const CUSTOM_SPLITS_STORAGE_KEY = 'he_bb_custom_splits_v1';

/** Загрузить пользовательские сплит-шаблоны (Шаг 3 «Свой сплит»). */
export function loadCustomSplitPatterns(): SplitPattern[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(CUSTOM_SPLITS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p: any) => p && typeof p.id === 'string' && Array.isArray(p.schedule) && p.schedule.length > 0)
      .map((p: any) => {
        const cleanSchedule: ScheduleDay[] = p.schedule.map((d: any) =>
          d?.kind === 'тренировка'
            ? { kind: 'тренировка', character: d.character ?? 'тяж', sessionTag: d.sessionTag || 'FullBody' }
            : { kind: 'отдых', character: null }
        );
        const sessions = cleanSchedule.filter(d => d.kind === 'тренировка').length;
        return {
          ...p,
          rotationDays: Math.max(1, Number(p.rotationDays) || cleanSchedule.length),
          sessionsPerRotation: sessions,
          schedule: cleanSchedule,
        } as SplitPattern;
      })
      .filter((p: SplitPattern) => p.sessionsPerRotation > 0 && p.rotationDays > 0);
  } catch {
    return [];
  }
}

/** Создать SplitPattern из конструктора недели (дни 1..7 или произвольной длины). */
export function createCustomSplitPattern(
  name: string,
  schedule: ScheduleDay[],
  opts?: { id?: string; description?: string; level?: string[] },
): SplitPattern {
  const normalizedInput = Array.isArray(schedule) ? schedule : [];
  const hasTraining = normalizedInput.some(d => d?.kind === 'тренировка');
  const safeSchedule: ScheduleDay[] = !normalizedInput.length
    ? [{ kind: 'тренировка' as const, character: 'тяж' as const, sessionTag: 'FullBody' }]
    : hasTraining
      ? normalizedInput
      : [{ kind: 'тренировка' as const, character: 'тяж' as const, sessionTag: 'FullBody' }, ...normalizedInput.slice(1)];
  const sessions = safeSchedule.filter(d => d.kind === 'тренировка').length;
  const builtinIds = new Set(SPLIT_PATTERNS.map(p => p.id.toLowerCase()));
  const requestedId = typeof opts?.id === 'string' ? opts.id.trim() : '';
  const safeId = requestedId && !builtinIds.has(requestedId.toLowerCase())
    ? requestedId
    : `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    id: safeId,
    name: name.trim() || `Свой сплит ${sessions}×`,
    rotationDays: safeSchedule.length,
    sessionsPerRotation: sessions,
    schedule: safeSchedule,
    level: opts?.level || ['beginner', 'intermediate', 'advanced', 'enhanced'],
    description: opts?.description || `Пользовательский сплит: ${sessions} тренировок за ${safeSchedule.length} дн.`,
    direction: 'bodybuilding',
  };
}

/** Сохранить или обновить пользовательский сплит в localStorage. */
export function saveCustomSplitPattern(pattern: SplitPattern): SplitPattern[] {
  const list = loadCustomSplitPatterns();
  const idx = list.findIndex(p => p.id === pattern.id);
  if (idx >= 0) list[idx] = pattern;
  else list.push(pattern);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CUSTOM_SPLITS_STORAGE_KEY, JSON.stringify(list));
    }
  } catch { /* quota */ }
  return list;
}

/** Удалить пользовательский сплит по ID. */
export function deleteCustomSplitPattern(id: string): SplitPattern[] {
  const next = loadCustomSplitPatterns().filter(p => p.id !== id);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CUSTOM_SPLITS_STORAGE_KEY, JSON.stringify(next));
    }
  } catch { /* noop */ }
  return next;
}

export function getPattern(id: string): SplitPattern | undefined {
  const legacyIds: Record<string, string> = {
    ppl_6day: 'ppl_6',
    fullbody_3x: 'fullbody_3',
    ppl: 'ppl_6',
    push_pull_legs: 'ppl_6',
    push_pull_4: 'push_pull_2',
    'ppl 6x/week': 'ppl_6',
    'ppl_6day_detailed': 'ppl_6',
    fullbody: 'fullbody_3',
    full_body: 'fullbody_3',
  };
  const raw = String(id || '');
  const norm = raw.toLowerCase().trim().replace(/\s+/g, '_');
  const resolvedId = legacyIds[raw] ?? legacyIds[norm] ?? raw;
  const all = [...SPLIT_PATTERNS, ...loadCustomSplitPatterns()];
  let found = all.find(p => p.id === resolvedId);
  if (!found) found = all.find(p => p.id.toLowerCase() === String(resolvedId || '').toLowerCase());
  if (!found) {
    console.warn(`[bb-split-patterns] getPattern: pattern id="${id}" не найден. Доступные: ${SPLIT_PATTERNS.map(p => p.id).join(', ')}`);
  }
  return found;
}

/** Сессии одного прохода ротации (без отдыхов). */
export function sessionsOf(p: SplitPattern): ScheduleDay[] {
  return p.schedule.filter(d => d.kind === 'тренировка');
}

/** Циклический индекс дня ротации (для генерации нескольких недель). */
export function dayOfRotation(p: SplitPattern, absoluteDayIndex: number): ScheduleDay {
  if (!Number.isFinite(absoluteDayIndex) || absoluteDayIndex < 0) {
    console.warn(`[bb-split-patterns] dayOfRotation: invalid absoluteDayIndex=${absoluteDayIndex}, fallback 0`);
    absoluteDayIndex = 0;
  }
  const len = p?.schedule?.length || 0;
  if (len === 0) return { kind: 'отдых', character: null };
  const rot = Number.isFinite(p.rotationDays) && p.rotationDays > 0 ? p.rotationDays : len;
  return p.schedule[absoluteDayIndex % rot] || p.schedule[0];
}

/** Валидация инвариантов SPLIT_PATTERNS — schedule.length === rotationDays и training count === sessionsPerRotation */
export function validateSplitPatterns(): string[] {
  const errors: string[] = [];
  for (const p of SPLIT_PATTERNS) {
    if (p.schedule.length !== p.rotationDays) {
      errors.push(`${p.id}: schedule.length ${p.schedule.length} !== rotationDays ${p.rotationDays}`);
    }
    const training = p.schedule.filter(d => d.kind === 'тренировка').length;
    if (training !== p.sessionsPerRotation) {
      errors.push(`${p.id}: training ${training} !== sessionsPerRotation ${p.sessionsPerRotation}`);
    }
    if (training === 0) errors.push(`${p.id}: no training days`);
    // уровень должен содержать хотя бы один валидный токен
    const validLevels = new Set(['beginner','novice','intermediate','advanced','enhanced','II-KMS','KMS-MS']);
    if (!p.level.some(l => validLevels.has(l))) {
      errors.push(`${p.id}: level ${p.level.join(',')} не содержит валидных токенов`);
    }
  }
  return errors;
}

// Dev-time assert — в проде только warn, не бросает
try {
  const errs = validateSplitPatterns();
  if (errs.length > 0) console.warn(`[bb-split-patterns] Инвариант нарушен:\n` + errs.join('\n'));
} catch (bbErr) { console.warn('[bb-engine:bb-split-patterns]', bbErr); }
