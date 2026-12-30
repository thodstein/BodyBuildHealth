/**
 * program-library-v2.engine.ts — L-Pd2 «Библиотека программ v2».
 *
 * Дополнительные шаблоны в форме `FullProgram` (совместимы с `cloneFromLibrary`,
 * `getAllPrograms`-подобными потребителями и UI-путём применения библиотеки):
 *   • GZCLP — 4 дня, схема T1/T2/T3;
 *   • nSuns 5/3/1 LP — упрощённая 4-дневная версия;
 *   • PPL — Push/Pull/Legs 6 дней;
 *   • Upper/Lower — 4 дня (сила + гипертрофия);
 *   • RP-стиль гипертрофия — 4 дня, 5 недель с делодом (объёмная прогрессия).
 *
 * ВАЖНО (границы):
 *  - Это ШАБЛОНЫ «по мотивам» (см. `sourceNote`), а не официальные планы авторов
 *    методик и не медицинские рекомендации.
 *  - RPE/RIR — только из существующих диапазонов библиотеки (RPE 6–9, RIR 1–4);
 *    числа подходов/повторов — шаблонные ориентиры, не научные нормы.
 *  - `complete-program-library.engine.ts` не изменяется: отсюда импортируются
 *    только типы `FullProgram` / `ProgramDay` / `ProgramWeek`.
 */
import type { FullProgram, ProgramDay, ProgramWeek } from '../complete-program-library.engine';

export interface ProgramLibraryV2Item extends FullProgram {
  /** Провенанс: шаблон «по мотивам», не официальный план и не медицинская рекомендация. */
  sourceNote: string;
}

interface V2ExerciseSpec {
  name: string;
  sets: number;
  reps: string;
  /** RIR-ориентир из диапазона библиотеки (1–4); RPE считается как 10 − RIR. */
  rir: number;
  restSec: number;
  notes?: string;
  progression?: string;
}

interface V2DaySpec {
  name: string;
  focus: string;
  exercises: V2ExerciseSpec[];
}

interface V2WeekPlan {
  weeks: number;
  /** Номер недели делода (1-based); не задан — планового делода нет. */
  deloadWeek?: number;
  /** Явные множители объёма по неделям (0-based); иначе дефолт по фазе. */
  volumeMultipliers?: number[];
  /** Явные множители интенсивности по неделям (0-based); иначе дефолт по фазе. */
  intensityMultipliers?: number[];
  phaseForWeek?: (week: number) => string;
}

const WARMUP = '5–8 мин: суставная разминка + 2–3 подводящих подхода под первое упражнение.';
const COOLDOWN = '5 мин: снижение ЧСС, растяжка целевых мышц.';
const DEFAULT_NOTES = 'RIR-ориентир; техника в приоритете, без отказа в первых неделях.';
const DEFAULT_PROGRESSION = 'Двойная прогрессия: +1 повтор до верхней границы → +минимальный шаг веса.';

const T1_PROGRESSION = 'T1: 5×3 → 6×2 → 10×1 при застое; затем +вес и снова с 5×3 — ориентир.';
const T2_PROGRESSION = 'T2: 3×10 → 3×8 → 3×6 при застое; затем +вес и снова с 3×10 — ориентир.';
const T3_PROGRESSION = 'T3: 3×15+; +вес, когда все подходы доходят до верхней границы — ориентир.';

const COMMON_WARNINGS = [
  'Шаблон «по мотивам»: не официальный план автора методики и не медицинская рекомендация — ориентир.',
  'RPE/RIR и проценты — практические ориентиры из диапазонов библиотеки, не научные нормы.',
  'При боли/заболеваниях или после перерыва обратитесь к специалисту.',
];

const EXPECTED_RESULTS =
  'Рост силы и/или мышечной массы при систематическом тренинге и адекватном питании; индивидуальный ответ различается.';

function buildDay(dayNumber: number, spec: V2DaySpec, deload: boolean): ProgramDay {
  return {
    day: dayNumber,
    name: spec.name,
    focus: spec.focus,
    warmup: WARMUP,
    exercises: spec.exercises.map((ex) => {
      const baseRir = Math.max(0, Math.min(5, ex.rir));
      // Делод: на 2 RIR выше (потолок 4 → RPE не ниже 6), минус один подход.
      const rir = deload ? Math.min(4, baseRir + 2) : baseRir;
      const sets = deload ? Math.max(1, ex.sets - 1) : ex.sets;
      return {
        name: ex.name,
        sets,
        reps: ex.reps,
        rpe: 10 - rir,
        rir,
        restSec: ex.restSec,
        notes: ex.notes ?? DEFAULT_NOTES,
        progression: ex.progression ?? DEFAULT_PROGRESSION,
      };
    }),
    cooldown: COOLDOWN,
  };
}

function buildWeeks(days: V2DaySpec[], plan: V2WeekPlan): ProgramWeek[] {
  const weeks: ProgramWeek[] = [];
  for (let week = 1; week <= plan.weeks; week += 1) {
    const deload = plan.deloadWeek === week;
    const phase = plan.phaseForWeek
      ? plan.phaseForWeek(week)
      : deload
        ? 'deload'
        : week <= Math.ceil(plan.weeks / 2)
          ? 'accumulation'
          : 'intensification';
    const volumeMultiplier =
      plan.volumeMultipliers?.[week - 1] ?? (deload ? 0.6 : phase === 'accumulation' ? 1.0 : 1.05);
    const intensityMultiplier =
      plan.intensityMultipliers?.[week - 1] ?? (deload ? 0.7 : phase === 'accumulation' ? 0.9 : 1.0);
    weeks.push({
      week,
      phase,
      volumeMultiplier,
      intensityMultiplier,
      deload,
      days: days.map((spec, index) => buildDay(index + 1, spec, deload)),
    });
  }
  return weeks;
}

/* ═══════════════════════════════════════════════════════════════════════════
 * 1. GZCLP — 4 дня, схема T1 / T2 / T3
 * ═══════════════════════════════════════════════════════════════════════════ */

const GZCLP_DAYS: V2DaySpec[] = [
  {
    name: 'День 1 — Присед T1',
    focus: 'Присед (T1) / Жим лёжа (T2) / Тяга верхнего блока (T3)',
    exercises: [
      {
        name: 'Приседания со штангой',
        sets: 5,
        reps: '3',
        rir: 2,
        restSec: 180,
        notes: 'T1: 5×3; при застое перейти на 6×2 → 10×1',
        progression: T1_PROGRESSION,
      },
      {
        name: 'Жим штанги лёжа',
        sets: 3,
        reps: '10',
        rir: 3,
        restSec: 120,
        notes: 'T2: 3×10; при застое перейти на 3×8 → 3×6',
        progression: T2_PROGRESSION,
      },
      {
        name: 'Тяга верхнего блока широким хватом',
        sets: 3,
        reps: '15+',
        rir: 2,
        restSec: 90,
        notes: 'T3: 3×15+ (AMRAP в последнем подходе)',
        progression: T3_PROGRESSION,
      },
    ],
  },
  {
    name: 'День 2 — Становая T1',
    focus: 'Становая (T1) / Жим стоя (T2) / Тяга штанги в наклоне (T3)',
    exercises: [
      {
        name: 'Становая тяга (классика)',
        sets: 5,
        reps: '3',
        rir: 2,
        restSec: 180,
        notes: 'T1: 5×3; при застое перейти на 6×2 → 10×1',
        progression: T1_PROGRESSION,
      },
      {
        name: 'Армейский жим стоя',
        sets: 3,
        reps: '10',
        rir: 3,
        restSec: 120,
        notes: 'T2: 3×10; при застое перейти на 3×8 → 3×6',
        progression: T2_PROGRESSION,
      },
      {
        name: 'Тяга штанги в наклоне (прямой хват)',
        sets: 3,
        reps: '15+',
        rir: 2,
        restSec: 90,
        notes: 'T3: 3×15+ (AMRAP в последнем подходе)',
        progression: T3_PROGRESSION,
      },
    ],
  },
  {
    name: 'День 3 — Жим лёжа T1',
    focus: 'Жим лёжа (T1) / Присед (T2) / Тяга верхнего блока (T3)',
    exercises: [
      {
        name: 'Жим штанги лёжа',
        sets: 5,
        reps: '3',
        rir: 2,
        restSec: 180,
        notes: 'T1: 5×3; при застое перейти на 6×2 → 10×1',
        progression: T1_PROGRESSION,
      },
      {
        name: 'Приседания со штангой',
        sets: 3,
        reps: '10',
        rir: 3,
        restSec: 150,
        notes: 'T2: 3×10; при застое перейти на 3×8 → 3×6',
        progression: T2_PROGRESSION,
      },
      {
        name: 'Тяга верхнего блока широким хватом',
        sets: 3,
        reps: '15+',
        rir: 2,
        restSec: 90,
        notes: 'T3: 3×15+ (AMRAP в последнем подходе)',
        progression: T3_PROGRESSION,
      },
    ],
  },
  {
    name: 'День 4 — Жим стоя T1',
    focus: 'Жим стоя (T1) / Становая (T2) / Тяга штанги в наклоне (T3)',
    exercises: [
      {
        name: 'Армейский жим стоя',
        sets: 5,
        reps: '3',
        rir: 2,
        restSec: 180,
        notes: 'T1: 5×3; при застое перейти на 6×2 → 10×1',
        progression: T1_PROGRESSION,
      },
      {
        name: 'Становая тяга (классика)',
        sets: 3,
        reps: '10',
        rir: 3,
        restSec: 150,
        notes: 'T2: 3×10; при застое перейти на 3×8 → 3×6',
        progression: T2_PROGRESSION,
      },
      {
        name: 'Тяга штанги в наклоне (прямой хват)',
        sets: 3,
        reps: '15+',
        rir: 2,
        restSec: 90,
        notes: 'T3: 3×15+ (AMRAP в последнем подходе)',
        progression: T3_PROGRESSION,
      },
    ],
  },
];

const GZCLP: ProgramLibraryV2Item = {
  id: 'lib2_gzclp',
  name: 'GZCLP — T1/T2/T3 (4 дня)',
  author: 'Библиотека v2 (шаблон по мотивам)',
  type: 'Full Body 4x/week (T1/T2/T3)',
  goal: 'strength',
  direction: 'strength',
  level: 'beginner',
  durationWeeks: 8,
  daysPerWeek: 4,
  sessionTimeMin: '45-60',
  description:
    'Линейная прогрессия для новичка в схеме T1/T2/T3: тяжёлый базовый T1 (5×3), средний T2 (3×10) и объёмный T3 (3×15+). 4 дня в неделю.',
  targetAudience: 'Новички (0–12 месяцев) и те, кому нужна простая линейная прогрессия на базе.',
  equipmentNeeded: ['barbell', 'rack', 'bench', 'plates', 'cable'],
  weeks: buildWeeks(GZCLP_DAYS, {
    weeks: 8,
    phaseForWeek: (week) => (week <= 4 ? 'accumulation' : 'intensification'),
  }),
  progressionModel:
    'Схема T1/T2/T3: T1 5×3 → 6×2 → 10×1 при застое, затем +вес и снова с 5×3; T2 3×10 → 3×8 → 3×6; T3 3×15+ с добавлением веса у верхней границы. Ориентир.',
  deloadProtocol:
    'Планового делода нет: при застое перейдите на следующую схему T1 и повторите попытку с более лёгкого веса (ориентир).',
  customization: [
    'Уберите день 4 — получится 3-дневный вариант A/B (День 1, День 2, День 3 по кругу).',
    'T3 можно менять на доступное оборудование (тяга блока ↔ подтягивания, тяга штанги ↔ тяга гантели).',
    'T2 можно заменить на родственный вариант (жим лёжа ↔ жим гантелей, присед ↔ фронтальный присед).',
  ],
  warnings: COMMON_WARNINGS,
  expectedResults: EXPECTED_RESULTS,
  sourceNote: 'Шаблон по мотивам GZCLP (T1/T2/T3) — не официальный план автора; ориентир, не медицинская рекомендация.',
};

/* ═══════════════════════════════════════════════════════════════════════════
 * 2. nSuns 5/3/1 LP — упрощённая 4-дневная версия
 * ═══════════════════════════════════════════════════════════════════════════ */

const NSUNS_531_DAYS: V2DaySpec[] = [
  {
    name: 'День 1 — Жим лёжа T1 + Жим стоя',
    focus: 'Жим лёжа (T1) / Жим стоя / Трицепс / Тяга блока',
    exercises: [
      {
        name: 'Жим штанги лёжа — 5/3/1',
        sets: 5,
        reps: '3',
        rir: 2,
        restSec: 180,
        notes: 'T1: волна 5/3/1 (3 подхода) + 2 подхода-бэкофф; % от тренировочного максимума — ориентир',
        progression:
          'Волна 5/3/1: каждую неделю рабочий вес растёт (ориентир); при застое — сброс веса и повторная волна.',
      },
      {
        name: 'Армейский жим стоя',
        sets: 4,
        reps: '6-8',
        rir: 3,
        restSec: 120,
        notes: 'Подсобка после жима лёжа; вес умеренный',
        progression: DEFAULT_PROGRESSION,
      },
      {
        name: 'Тяга верхнего блока широким хватом',
        sets: 3,
        reps: '10-12',
        rir: 3,
        restSec: 90,
        notes: 'Тяговая подсобка на спину',
        progression: DEFAULT_PROGRESSION,
      },
      {
        name: 'Французский жим лёжа (EZ-гриф)',
        sets: 3,
        reps: '10-12',
        rir: 2,
        restSec: 90,
        notes: 'Изоляция на трицепс',
        progression: DEFAULT_PROGRESSION,
      },
    ],
  },
  {
    name: 'День 2 — Присед T1 + Становая',
    focus: 'Присед (T1) / Становая / Румынская тяга / Пресс',
    exercises: [
      {
        name: 'Приседания со штангой — 5/3/1',
        sets: 5,
        reps: '3',
        rir: 2,
        restSec: 180,
        notes: 'T1: волна 5/3/1 (3 подхода) + 2 подхода-бэкофф; % от тренировочного максимума — ориентир',
        progression:
          'Волна 5/3/1: каждую неделю рабочий вес растёт (ориентир); при застое — сброс веса и повторная волна.',
      },
      {
        name: 'Становая тяга (классика)',
        sets: 3,
        reps: '5',
        rir: 2,
        restSec: 150,
        notes: 'Бэкофф-подсобка после приседа: умеренный вес, техника',
        progression: DEFAULT_PROGRESSION,
      },
      {
        name: 'Румынская тяга',
        sets: 3,
        reps: '8-10',
        rir: 3,
        restSec: 120,
        notes: 'Задняя цепь; растяжение под контролем',
        progression: DEFAULT_PROGRESSION,
      },
      {
        name: 'Скручивания в верхнем блоке',
        sets: 3,
        reps: '12-15',
        rir: 2,
        restSec: 60,
        notes: 'Кор',
        progression: DEFAULT_PROGRESSION,
      },
    ],
  },
  {
    name: 'День 3 — Жим стоя T1 + Жим лёжа',
    focus: 'Жим стоя (T1) / Жим лёжа / Подтягивания / Тяга штанги',
    exercises: [
      {
        name: 'Армейский жим стоя — 5/3/1',
        sets: 5,
        reps: '3',
        rir: 2,
        restSec: 180,
        notes: 'T1: волна 5/3/1 (3 подхода) + 2 подхода-бэкофф; % от тренировочного максимума — ориентир',
        progression:
          'Волна 5/3/1: каждую неделю рабочий вес растёт (ориентир); при застое — сброс веса и повторная волна.',
      },
      {
        name: 'Жим штанги лёжа',
        sets: 4,
        reps: '6-8',
        rir: 3,
        restSec: 120,
        notes: 'Подсобка после жима стоя; умеренный вес',
        progression: DEFAULT_PROGRESSION,
      },
      {
        name: 'Подтягивания (прямой хват)',
        sets: 4,
        reps: '8-10',
        rir: 2,
        restSec: 120,
        notes: 'Если 8–10 пока не выходят — резиновая лента или тяга блока',
        progression: DEFAULT_PROGRESSION,
      },
      {
        name: 'Тяга штанги в наклоне (прямой хват)',
        sets: 3,
        reps: '10-12',
        rir: 2,
        restSec: 90,
        notes: 'Спина; без рывков корпусом',
        progression: DEFAULT_PROGRESSION,
      },
    ],
  },
  {
    name: 'День 4 — Становая T1 + Присед',
    focus: 'Становая (T1) / Присед / Румынская тяга / Ягодичный мост',
    exercises: [
      {
        name: 'Становая тяга (классика) — 5/3/1',
        sets: 5,
        reps: '3',
        rir: 2,
        restSec: 180,
        notes: 'T1: волна 5/3/1 (3 подхода) + 2 подхода-бэкофф; % от тренировочного максимума — ориентир',
        progression:
          'Волна 5/3/1: каждую неделю рабочий вес растёт (ориентир); при застое — сброс веса и повторная волна.',
      },
      {
        name: 'Приседания со штангой',
        sets: 3,
        reps: '5',
        rir: 2,
        restSec: 150,
        notes: 'Бэкофф-подсобка после становой: умеренный вес, техника',
        progression: DEFAULT_PROGRESSION,
      },
      {
        name: 'Румынская тяга',
        sets: 3,
        reps: '8-10',
        rir: 3,
        restSec: 120,
        notes: 'Задняя цепь; контролируемое опускание',
        progression: DEFAULT_PROGRESSION,
      },
      {
        name: 'Ягодичный мост со штангой',
        sets: 3,
        reps: '10-12',
        rir: 2,
        restSec: 90,
        notes: 'Ягодицы; пауза вверху',
        progression: DEFAULT_PROGRESSION,
      },
    ],
  },
];

const NSUNS_531_4D: ProgramLibraryV2Item = {
  id: 'lib2_nsuns_531_4d',
  name: 'nSuns 5/3/1 LP — 4 дня (упрощённо)',
  author: 'Библиотека v2 (шаблон по мотивам)',
  type: 'Upper/Lower 4x/week (5/3/1 LP)',
  goal: 'strength',
  direction: 'strength',
  level: 'intermediate',
  durationWeeks: 4,
  daysPerWeek: 4,
  sessionTimeMin: '60-80',
  description:
    'Упрощённая 4-дневная версия nSuns 5/3/1 LP: один тяжёлый лифт дня по волне 5/3/1 плюс подсобка на жим, тягу и ноги; последняя неделя цикла — делод.',
  targetAudience: 'Средний уровень (1–3 года), знаком с базовыми лифтами и волной 5/3/1.',
  equipmentNeeded: ['barbell', 'rack', 'bench', 'plates', 'cable', 'pull-up bar'],
  weeks: buildWeeks(NSUNS_531_DAYS, {
    weeks: 4,
    deloadWeek: 4,
    phaseForWeek: (week) => (week === 4 ? 'deload' : 'accumulation'),
  }),
  progressionModel:
    'Волна 5/3/1 на главном лифте дня (3 рабочих подхода + бэкофф) и рост тренировочного максимума по неделям; % от максимума — ориентир. Упрощение: по одному T1 в день вместо полного объёма nSuns.',
  deloadProtocol:
    'Каждая 4-я неделя — делод: −1 подход, RIR выше на 2, множители объёма/интенсивности 0.6/0.7 (ориентир).',
  customization: [
    'Замените подсобку на доступное оборудование (тяга блока ↔ подтягивания, жим гантелей ↔ жим штанги).',
    'Для 3-дневного графика чередуйте дни 1–2–3 и 4–1–2 по неделям.',
    'Проценты 5/3/1 подставляйте от своего тренировочного максимума вручную — шаблон их не хранит.',
  ],
  warnings: COMMON_WARNINGS,
  expectedResults: EXPECTED_RESULTS,
  sourceNote:
    'Упрощённая 4-дневная версия по мотивам nSuns 5/3/1 LP — не официальный план; ориентир, не медицинская рекомендация.',
};

/* ═══════════════════════════════════════════════════════════════════════════
 * 3. PPL — Push / Pull / Legs, 6 дней
 * ═══════════════════════════════════════════════════════════════════════════ */

const PPL_6_DAYS: V2DaySpec[] = [
  {
    name: 'Push A — грудь / дельты / трицепс',
    focus: 'Грудь / передние и средние дельты / трицепс',
    exercises: [
      { name: 'Жим штанги лёжа', sets: 4, reps: '6-8', rir: 2, restSec: 150, notes: 'Базовый жим Push A' },
      { name: 'Жим гантелей на наклонной (30°)', sets: 3, reps: '8-12', rir: 2, restSec: 120 },
      { name: 'Разводка гантелей лёжа', sets: 3, reps: '12-15', rir: 2, restSec: 90 },
      {
        name: 'Махи гантелями в стороны',
        sets: 3,
        reps: '12-15',
        rir: 1,
        restSec: 90,
        notes: 'Средние дельты; без раскачки',
      },
      { name: 'Французский жим лёжа (EZ-гриф)', sets: 3, reps: '10-12', rir: 2, restSec: 90 },
    ],
  },
  {
    name: 'Pull A — спина / бицепс',
    focus: 'Широчайшие / спина / задняя дельта / бицепс',
    exercises: [
      { name: 'Подтягивания (прямой хват)', sets: 4, reps: '6-10', rir: 2, restSec: 150 },
      { name: 'Тяга штанги в наклоне (прямой хват)', sets: 4, reps: '8-12', rir: 2, restSec: 150 },
      { name: 'Тяга верхнего блока широким хватом', sets: 3, reps: '10-12', rir: 2, restSec: 90 },
      { name: 'Махи в наклоне на заднюю дельту', sets: 3, reps: '12-15', rir: 2, restSec: 60 },
      { name: 'Подъём штанги на бицепс стоя', sets: 3, reps: '10-12', rir: 2, restSec: 90 },
    ],
  },
  {
    name: 'Legs A — квадрицепс / задняя цепь',
    focus: 'Квадрицепс / хамстринги / ягодицы / икры',
    exercises: [
      { name: 'Приседания со штангой', sets: 4, reps: '6-8', rir: 2, restSec: 180 },
      { name: 'Румынская тяга', sets: 4, reps: '8-10', rir: 2, restSec: 150 },
      { name: 'Гакк-приседания', sets: 3, reps: '10-12', rir: 2, restSec: 120 },
      { name: 'Сгибания ног в тренажёре лёжа', sets: 3, reps: '10-12', rir: 2, restSec: 90 },
      { name: 'Подъёмы на носки стоя', sets: 4, reps: '12-15', rir: 1, restSec: 60 },
      { name: 'Скручивания в верхнем блоке', sets: 3, reps: '12-15', rir: 2, restSec: 60 },
    ],
  },
  {
    name: 'Push B — плечи / грудь / трицепс',
    focus: 'Дельты / верх груди / трицепс',
    exercises: [
      { name: 'Армейский жим стоя', sets: 4, reps: '6-8', rir: 2, restSec: 150 },
      { name: 'Жим гантелей лёжа', sets: 4, reps: '8-12', rir: 2, restSec: 120 },
      { name: 'Разводка гантелей на наклонной', sets: 3, reps: '12-15', rir: 2, restSec: 90 },
      { name: 'Махи гантелями в стороны', sets: 3, reps: '12-15', rir: 1, restSec: 90 },
      { name: 'Разгибания на трицепс в верхнем блоке', sets: 3, reps: '10-12', rir: 2, restSec: 90 },
    ],
  },
  {
    name: 'Pull B — спина / бицепс',
    focus: 'Толщина спины / задняя дельта / бицепс',
    exercises: [
      { name: 'Становая тяга (классика)', sets: 3, reps: '5', rir: 2, restSec: 180 },
      { name: 'Тяга гантели в наклоне одной рукой', sets: 4, reps: '8-12', rir: 2, restSec: 120 },
      { name: 'Тяга верхнего блока обратным хватом', sets: 3, reps: '10-12', rir: 2, restSec: 90 },
      { name: 'Тяга к лицу (задняя дельта)', sets: 3, reps: '12-15', rir: 2, restSec: 60 },
      { name: 'Сгибания на бицепс в блоке', sets: 3, reps: '10-12', rir: 2, restSec: 90 },
    ],
  },
  {
    name: 'Legs B — квадрицепс / ягодицы / икры',
    focus: 'Квадрицепс / ягодицы / хамстринги / икры',
    exercises: [
      { name: 'Фронтальные приседания', sets: 4, reps: '6-8', rir: 2, restSec: 180 },
      { name: 'Болгарские сплит-приседания', sets: 3, reps: '8-10', rir: 2, restSec: 120 },
      { name: 'Разгибания ног в тренажёре', sets: 3, reps: '10-12', rir: 2, restSec: 90 },
      { name: 'Сгибания ног в тренажёре лёжа', sets: 3, reps: '10-12', rir: 2, restSec: 90 },
      { name: 'Подъёмы на носки сидя', sets: 4, reps: '12-15', rir: 1, restSec: 60 },
      { name: 'Скручивания в верхнем блоке', sets: 3, reps: '12-15', rir: 2, restSec: 60 },
    ],
  },
];

const PPL_6: ProgramLibraryV2Item = {
  id: 'lib2_ppl6_hypertrophy',
  name: 'PPL — Push/Pull/Legs 6 дней',
  author: 'Библиотека v2 (шаблон по мотивам)',
  type: 'Push/Pull/Legs 6x/week',
  goal: 'hypertrophy',
  direction: 'bodybuilding',
  level: 'advanced',
  durationWeeks: 8,
  daysPerWeek: 6,
  sessionTimeMin: '55-75',
  description:
    'Push/Pull/Legs дважды в неделю: 6 сессий, два разных дня на каждое движение (A/B), RIR 1–2 у изоляции и 2 у базы; последняя неделя — делод.',
  targetAudience: 'Продвинутые (3+ года) с высоким восстановлением и временем на 6 тренировок в неделю.',
  equipmentNeeded: ['barbell', 'rack', 'bench', 'plates', 'dumbbell', 'cable', 'machine', 'pull-up bar'],
  weeks: buildWeeks(PPL_6_DAYS, { weeks: 8, deloadWeek: 8 }),
  progressionModel:
    'Двойная прогрессия по повторениям и весу в диапазонах 6–15; недели 1–4 — накопление, 5–7 — интенсификация, 8 — делод (ориентир).',
  deloadProtocol:
    '8-я неделя: −1 подход на упражнение, RIR выше на 2, множители объёма/интенсивности 0.6/0.7 (ориентир).',
  customization: [
    'Для 3–4 дней оставьте Push A / Pull A / Legs A (и один день B по желанию).',
    'Упражнения взаимозаменяемы внутри паттерна: жим штанги ↔ жим гантелей, гакк ↔ жим ногами.',
    'Следите за самочувствием: 6 дней в неделю — высокий объём, при усталости сокращайте подходы.',
  ],
  warnings: COMMON_WARNINGS,
  expectedResults: EXPECTED_RESULTS,
  sourceNote: 'Шаблон по мотивам Push/Pull/Legs 6 дней — не официальный план; ориентир, не медицинская рекомендация.',
};

/* ═══════════════════════════════════════════════════════════════════════════
 * 4. Upper / Lower — 4 дня (сила + гипертрофия)
 * ═══════════════════════════════════════════════════════════════════════════ */

const UPPER_LOWER_4_DAYS: V2DaySpec[] = [
  {
    name: 'Upper A — силовой верх',
    focus: 'Грудь / спина / плечи / руки (тяжёлые диапазоны)',
    exercises: [
      { name: 'Жим штанги лёжа', sets: 4, reps: '5-6', rir: 2, restSec: 150 },
      { name: 'Тяга штанги в наклоне (прямой хват)', sets: 4, reps: '5-6', rir: 2, restSec: 150 },
      { name: 'Армейский жим стоя', sets: 3, reps: '6-8', rir: 2, restSec: 120 },
      { name: 'Подтягивания (прямой хват)', sets: 3, reps: '6-10', rir: 2, restSec: 120 },
      { name: 'Французский жим лёжа (EZ-гриф)', sets: 3, reps: '10-12', rir: 2, restSec: 90 },
      { name: 'Подъём штанги на бицепс стоя', sets: 3, reps: '10-12', rir: 2, restSec: 90 },
    ],
  },
  {
    name: 'Lower A — силовой низ',
    focus: 'Квадрицепс / хамстринги / ягодицы / икры',
    exercises: [
      { name: 'Приседания со штангой', sets: 4, reps: '5-6', rir: 2, restSec: 180 },
      { name: 'Румынская тяга', sets: 3, reps: '6-8', rir: 2, restSec: 150 },
      { name: 'Гакк-приседания', sets: 3, reps: '8-10', rir: 2, restSec: 120 },
      { name: 'Сгибания ног в тренажёре лёжа', sets: 3, reps: '10-12', rir: 2, restSec: 90 },
      { name: 'Подъёмы на носки стоя', sets: 4, reps: '12-15', rir: 1, restSec: 60 },
      { name: 'Скручивания в верхнем блоке', sets: 3, reps: '12-15', rir: 2, restSec: 60 },
    ],
  },
  {
    name: 'Upper B — объёмный верх',
    focus: 'Грудь / спина / дельты / руки (средние диапазоны)',
    exercises: [
      { name: 'Жим гантелей на наклонной (30°)', sets: 4, reps: '8-12', rir: 2, restSec: 120 },
      { name: 'Тяга верхнего блока широким хватом', sets: 4, reps: '8-12', rir: 2, restSec: 120 },
      { name: 'Жим гантелей сидя', sets: 3, reps: '8-12', rir: 2, restSec: 120 },
      { name: 'Тяга гантели в наклоне одной рукой', sets: 3, reps: '10-12', rir: 2, restSec: 90 },
      { name: 'Махи гантелями в стороны', sets: 3, reps: '12-15', rir: 1, restSec: 90 },
      { name: 'Разгибания на трицепс в верхнем блоке', sets: 3, reps: '10-12', rir: 2, restSec: 90 },
      { name: 'Сгибания на бицепс в блоке', sets: 3, reps: '10-12', rir: 2, restSec: 90 },
    ],
  },
  {
    name: 'Lower B — объёмный низ',
    focus: 'Квадрицепс / ягодицы / хамстринги / икры',
    exercises: [
      { name: 'Фронтальные приседания', sets: 4, reps: '8-10', rir: 2, restSec: 180 },
      { name: 'Ягодичный мост со штангой', sets: 3, reps: '8-12', rir: 2, restSec: 120 },
      { name: 'Болгарские сплит-приседания', sets: 3, reps: '8-10', rir: 2, restSec: 120 },
      { name: 'Разгибания ног в тренажёре', sets: 3, reps: '10-12', rir: 2, restSec: 90 },
      { name: 'Сгибания ног в тренажёре лёжа', sets: 3, reps: '10-12', rir: 2, restSec: 90 },
      { name: 'Подъёмы на носки стоя', sets: 4, reps: '12-15', rir: 1, restSec: 60 },
    ],
  },
];

const UPPER_LOWER_4: ProgramLibraryV2Item = {
  id: 'lib2_ul4_strength_hypertrophy',
  name: 'Upper/Lower 4 дня — сила + гипертрофия',
  author: 'Библиотека v2 (шаблон по мотивам)',
  type: 'Upper/Lower 4x/week',
  goal: 'hypertrophy',
  direction: 'bodybuilding',
  level: 'intermediate',
  durationWeeks: 8,
  daysPerWeek: 4,
  sessionTimeMin: '60-75',
  description:
    'Верх/Низ 4 дня: два силовых дня в диапазоне 5–6 повторов и два объёмных в диапазоне 8–15; двойная прогрессия и делод на 8-й неделе.',
  targetAudience: 'Средний уровень (1–3 года), хочет сочетать силу и массу в 4 тренировках в неделю.',
  equipmentNeeded: ['barbell', 'rack', 'bench', 'plates', 'dumbbell', 'cable', 'machine', 'pull-up bar'],
  weeks: buildWeeks(UPPER_LOWER_4_DAYS, { weeks: 8, deloadWeek: 8 }),
  progressionModel:
    'Двойная прогрессия: на силовых днях 5–6 → 6–8 повторов, на объёмных 8–15; недели 1–4 — накопление, 5–7 — интенсификация, 8 — делод (ориентир).',
  deloadProtocol:
    '8-я неделя: −1 подход на упражнение, RIR выше на 2, множители объёма/интенсивности 0.6/0.7 (ориентир).',
  customization: [
    'Для 3 дней чередуйте Upper A / Lower A / Upper B по неделям.',
    'Замените упражнения на доступные по оборудованию внутри того же паттерна.',
    'Можно сдвинуть акцент: больше объёма в Upper B или Lower B под отстающую группу.',
  ],
  warnings: COMMON_WARNINGS,
  expectedResults: EXPECTED_RESULTS,
  sourceNote: 'Шаблон по мотивам Upper/Lower 4 дня — не официальная программа; ориентир, не медицинская рекомендация.',
};

/* ═══════════════════════════════════════════════════════════════════════════
 * 5. RP-стиль гипертрофия — 4 дня, 5 недель с делодом
 * ═══════════════════════════════════════════════════════════════════════════ */

const RP_HYPERTROPHY_DAYS: V2DaySpec[] = [
  {
    name: 'Upper A — грудь / спина / плечи',
    focus: 'Грудь / широчайшие / дельты / руки',
    exercises: [
      { name: 'Жим штанги лёжа', sets: 3, reps: '8-10', rir: 2, restSec: 150 },
      { name: 'Тяга штанги в наклоне (прямой хват)', sets: 3, reps: '8-10', rir: 2, restSec: 150 },
      { name: 'Жим гантелей сидя', sets: 3, reps: '10-12', rir: 2, restSec: 120 },
      { name: 'Тяга верхнего блока широким хватом', sets: 3, reps: '10-12', rir: 2, restSec: 90 },
      { name: 'Махи гантелями в стороны', sets: 3, reps: '12-15', rir: 1, restSec: 90 },
      { name: 'Подъём штанги на бицепс стоя', sets: 3, reps: '10-12', rir: 2, restSec: 90 },
      { name: 'Французский жим лёжа (EZ-гриф)', sets: 3, reps: '10-12', rir: 2, restSec: 90 },
    ],
  },
  {
    name: 'Lower A — квадрицепс / задняя цепь',
    focus: 'Квадрицепс / хамстринги / ягодицы / икры',
    exercises: [
      { name: 'Приседания со штангой', sets: 3, reps: '6-8', rir: 2, restSec: 180 },
      { name: 'Румынская тяга', sets: 3, reps: '8-10', rir: 2, restSec: 150 },
      { name: 'Гакк-приседания', sets: 3, reps: '10-12', rir: 2, restSec: 120 },
      { name: 'Сгибания ног в тренажёре лёжа', sets: 3, reps: '10-12', rir: 2, restSec: 90 },
      { name: 'Подъёмы на носки стоя', sets: 4, reps: '12-15', rir: 1, restSec: 60 },
      { name: 'Скручивания в верхнем блоке', sets: 3, reps: '12-15', rir: 2, restSec: 60 },
    ],
  },
  {
    name: 'Upper B — верх тела, другой акцент',
    focus: 'Верх груди / широчайшие / задняя дельта / руки',
    exercises: [
      { name: 'Жим гантелей на наклонной (30°)', sets: 3, reps: '8-12', rir: 2, restSec: 120 },
      { name: 'Подтягивания (прямой хват)', sets: 3, reps: '6-10', rir: 2, restSec: 120 },
      { name: 'Тяга гантели в наклоне одной рукой', sets: 3, reps: '10-12', rir: 2, restSec: 90 },
      { name: 'Разводка гантелей лёжа', sets: 3, reps: '12-15', rir: 2, restSec: 90 },
      { name: 'Махи в наклоне на заднюю дельту', sets: 3, reps: '12-15', rir: 2, restSec: 60 },
      { name: 'Сгибания на бицепс в блоке', sets: 3, reps: '10-12', rir: 2, restSec: 90 },
      { name: 'Разгибания на трицепс в верхнем блоке', sets: 3, reps: '10-12', rir: 2, restSec: 90 },
    ],
  },
  {
    name: 'Lower B — квадрицепс / ягодицы / икры',
    focus: 'Квадрицепс / ягодицы / хамстринги / икры',
    exercises: [
      { name: 'Фронтальные приседания', sets: 3, reps: '8-10', rir: 2, restSec: 180 },
      { name: 'Ягодичный мост со штангой', sets: 3, reps: '8-12', rir: 2, restSec: 120 },
      { name: 'Болгарские сплит-приседания', sets: 3, reps: '8-10', rir: 2, restSec: 120 },
      { name: 'Разгибания ног в тренажёре', sets: 3, reps: '10-12', rir: 2, restSec: 90 },
      { name: 'Сгибания ног в тренажёре лёжа', sets: 3, reps: '10-12', rir: 2, restSec: 90 },
      { name: 'Подъёмы на носки сидя', sets: 4, reps: '12-15', rir: 1, restSec: 60 },
    ],
  },
];

const RP_HYPERTROPHY: ProgramLibraryV2Item = {
  id: 'lib2_rp_hypertrophy',
  name: 'RP-стиль гипертрофия — 4 дня, 5 недель',
  author: 'Библиотека v2 (шаблон по мотивам)',
  type: 'Upper/Lower 4x/week (5-week block)',
  goal: 'hypertrophy',
  direction: 'bodybuilding',
  level: 'intermediate',
  durationWeeks: 5,
  daysPerWeek: 4,
  sessionTimeMin: '60-75',
  description:
    'Блок на 5 недель по мотивам RP-стиля: 4 недели объём нарастает от умеренного к высокому (множители объёма 1.0 → 1.3), 5-я неделя — делод. 4 дня Верх/Низ.',
  targetAudience: 'Средний уровень (1–3 года), переносит растущий объём и готов к плановому делоду.',
  equipmentNeeded: ['barbell', 'rack', 'bench', 'plates', 'dumbbell', 'cable', 'machine', 'pull-up bar'],
  weeks: buildWeeks(RP_HYPERTROPHY_DAYS, {
    weeks: 5,
    deloadWeek: 5,
    volumeMultipliers: [1.0, 1.1, 1.2, 1.3, 0.6],
    intensityMultipliers: [0.85, 0.9, 0.95, 1.0, 0.65],
    phaseForWeek: (week) => (week === 5 ? 'deload' : week <= 2 ? 'accumulation' : 'intensification'),
  }),
  progressionModel:
    'Объёмная прогрессия блока (ориентир): недели 1–4 — множитель объёма 1.0 → 1.1 → 1.2 → 1.3 и интенсивности 0.85 → 1.0; 5-я неделя — делод. Внутри недель — двойная прогрессия по повторам.',
  deloadProtocol:
    '5-я неделя: −1 подход на упражнение, RIR выше на 2, множители объёма/интенсивности 0.6/0.65 (ориентир).',
  customization: [
    'Для 3 дней оставьте Upper A / Lower A / Upper B и добавляйте Lower B через неделю.',
    'Для 5 дней добавьте отдельный день рук или слабой группы — следите за восстановлением.',
    'Множители объёма по неделям — ориентир: сокращайте рост объёма, если не восстанавливаетесь.',
  ],
  warnings: COMMON_WARNINGS,
  expectedResults: EXPECTED_RESULTS,
  sourceNote:
    'Шаблон по мотивам RP-стиля (объёмная прогрессия MEV→MRV с делодом) — не официальный план Renaissance Periodization; ориентир, не медицинская рекомендация.',
};

/* ───────────────────────── Реестр и фильтры ───────────────────────── */

export const PROGRAM_LIBRARY_V2: ProgramLibraryV2Item[] = [GZCLP, NSUNS_531_4D, PPL_6, UPPER_LOWER_4, RP_HYPERTROPHY];

export function getProgramsV2(): ProgramLibraryV2Item[] {
  return PROGRAM_LIBRARY_V2;
}

export function getProgramsV2ByGoal(goal: string): ProgramLibraryV2Item[] {
  return PROGRAM_LIBRARY_V2.filter((p) => p.goal === goal);
}

export function getProgramsV2ByLevel(level: string): ProgramLibraryV2Item[] {
  return PROGRAM_LIBRARY_V2.filter((p) => p.level === level);
}

export function getProgramsV2ByDays(days: number): ProgramLibraryV2Item[] {
  return PROGRAM_LIBRARY_V2.filter((p) => p.daysPerWeek === days);
}
