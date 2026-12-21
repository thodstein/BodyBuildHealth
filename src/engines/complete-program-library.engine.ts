/**
 * Complete Training Program Library — 10 fully detailed programs.
 *
 * Each program includes:
 *  - Full week-by-week structure
 *  - Every exercise with sets/reps/RPE/rest
 *  - Progression model
 *  - Deload protocol
 *  - Who it's for
 *  - Customization options
 *
 * @module complete-program-library
 */

// ═══════════════════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════════════════
import { EXERCISE_CATALOG } from '../core/exercise-catalog';

export interface ProgramDay {
  day: number;
  name: string;
  focus: string;
  warmup: string;
  exercises: {
    name: string;
    sets: number;
    reps: string;
    rpe: number;
    rir: number;
    restSec: number;
    notes: string;
    progression: string;
  }[];
  cooldown: string;
}

export interface ProgramWeek {
  week: number;
  phase: string;
  volumeMultiplier: number;
  intensityMultiplier: number;
  days: ProgramDay[];
  deload: boolean;
}

export interface FullProgram {
  id: string;
  name: string;
  author: string;
  type: string;
  goal: 'strength' | 'hypertrophy' | 'powerlifting' | 'bodybuilding' | 'athletic' | 'rehab' | 'peaking';
  direction?: 'strength' | 'bodybuilding' | 'both';
  level: 'beginner' | 'intermediate' | 'advanced';
  durationWeeks: number;
  daysPerWeek: number;
  sessionTimeMin: string;
  description: string;
  targetAudience: string;
  equipmentNeeded: string[];
  weeks: ProgramWeek[];
  progressionModel: string;
  deloadProtocol: string;
  customization: string[];
  warnings: string[];
  expectedResults: string;
}

// ═══════════════════════════════════════════════════════════════════════════
// Program 1: Starting Strength Novice Linear Progression
// ═══════════════════════════════════════════════════════════════════════════

const STARTING_STRENGTH: FullProgram = {
  id: 'starting_strength',
  name: 'Starting Strength',
  author: 'Mark Rippetoe',
  type: 'Full Body 3x/week',
  goal: 'strength',
  direction: 'strength',
  level: 'beginner',
  durationWeeks: 12,
  daysPerWeek: 3,
  sessionTimeMin: '45-60',
  description:
    'Классическая программа для начинающих. 3 базовых упражнения в день, линейная прогрессия каждого упражнения на каждой тренировке. Простая, эффективная, проверенная десятилетиями.',
  targetAudience: 'Начинающие (0-6 месяцев тренировок). Худые новички, которым нужно быстро набрать силу и массу.',
  equipmentNeeded: ['barbell', 'rack', 'bench', 'plates'],
  warnings: [
    'Не добавляйте упражнения — программа минималистична по дизайну.',
    'GOMAD (Gallon Of Milk A Day) рекомендуется только очень худым.',
    'При плато 3 раза подряд — сбросить вес на 10% и работать обратно.',
  ],
  expectedResults: '+10-15 кг силы в месяц на основных движениях. +5-10 кг массы тела за 3-4 месяца.',
  progressionModel: 'Линейная: +2.5 кг верх (жим/OHP), +5 кг низ (присед/тяга) КАЖДУЮ тренировку.',
  deloadProtocol: 'При плато 3 раза: сброс 10% веса → работа обратно вверх с micro-plates (1.25 кг).',
  customization: [
    'Power Clean вместо Barbell Row для атлетизма.',
    'Chin-ups вместо Lat Pulldown если можете 5+.',
    'Back Extensions вместо Pull-ups в день B если спина устаёт.',
  ],
  weeks: [
    {
      week: 1,
      phase: 'accumulation',
      volumeMultiplier: 1.0,
      intensityMultiplier: 1.0,
      deload: false,
      days: [
        {
          day: 1,
          name: 'День A',
          focus: 'Squat + Press + Pull',
          warmup: '3 ramp-up sets per exercise',
          exercises: [
            {
              name: 'Squat',
              sets: 3,
              reps: '5',
              rpe: 8,
              rir: 2,
              restSec: 180,
              notes: '+2.5 кг каждый день A',
              progression: '+2.5 кг/тренировка',
            },
            {
              name: 'Bench Press',
              sets: 3,
              reps: '5',
              rpe: 8,
              rir: 2,
              restSec: 150,
              notes: '+2.5 кг',
              progression: '+2.5 кг/тренировка',
            },
            {
              name: 'Deadlift',
              sets: 1,
              reps: '5',
              rpe: 8.5,
              rir: 1.5,
              restSec: 180,
              notes: '+5 кг',
              progression: '+5 кг/тренировка',
            },
          ],
          cooldown: 'Static stretch hamstrings, hip flexors',
        },
        {
          day: 2,
          name: 'День B',
          focus: 'Squat + Press + Pull',
          warmup: '3 ramp-up sets',
          exercises: [
            {
              name: 'Squat',
              sets: 3,
              reps: '5',
              rpe: 8,
              rir: 2,
              restSec: 180,
              notes: 'Легче день A (80%) или фронтальный',
              progression: '80% дня A или Front Squat',
            },
            {
              name: 'Overhead Press',
              sets: 3,
              reps: '5',
              rpe: 8.5,
              rir: 1.5,
              restSec: 150,
              notes: '+1.25 кг',
              progression: '+1.25 кг/тренировка',
            },
            {
              name: 'Barbell Row / Power Clean',
              sets: 5,
              reps: '3',
              rpe: 7.5,
              rir: 2.5,
              restSec: 120,
              notes: 'Power Clean 5×3 или BB Row 3×5',
              progression: '+2.5 кг (Row)',
            },
          ],
          cooldown: 'Stretch lats, shoulders',
        },
        {
          day: 3,
          name: 'День A',
          focus: 'Squat + Press + Pull',
          warmup: '3 ramp-up sets',
          exercises: [
            {
              name: 'Squat',
              sets: 3,
              reps: '5',
              rpe: 8.5,
              rir: 1.5,
              restSec: 180,
              notes: '+2.5 кг от дня A',
              progression: '+2.5 кг от дня A',
            },
            {
              name: 'Bench Press',
              sets: 3,
              reps: '5',
              rpe: 8,
              rir: 2,
              restSec: 150,
              notes: '+2.5 кг от дня A',
              progression: '+2.5 кг',
            },
            {
              name: 'Deadlift',
              sets: 1,
              reps: '5',
              rpe: 9,
              rir: 1,
              restSec: 180,
              notes: '+5 кг от дня A',
              progression: '+5 кг',
            },
          ],
          cooldown: 'Full body stretch',
        },
      ],
    },
  ],
};

// ═══════════════════════════════════════════════════════════════════════════
// Program 2: 5/3/1 BBB (Boring But Big)
// ═══════════════════════════════════════════════════════════════════════════

const FIVE_THREE_ONE_BBB: FullProgram = {
  id: '531_bbb',
  name: '5/3/1 Boring But Big',
  author: 'Jim Wendler',
  type: 'Upper/Lower 4x/week',
  goal: 'strength',
  direction: 'strength',
  level: 'intermediate',
  durationWeeks: 4,
  daysPerWeek: 4,
  sessionTimeMin: '50-65',
  description:
    '4-недельный волновой цикл с основным движением 5/3/1 и 5×10 подсобки на 50-60% TM. Простая, устойчивая прогрессия. Встроенный deload.',
  targetAudience: 'Средний уровень (1-3 года тренировок). Те, кто перерос Starting Strength.',
  equipmentNeeded: ['barbell', 'rack', 'bench', 'pull-up bar', 'dumbbells'],
  warnings: [
    'TM (Training Max) = 85-90% от реального 1RM. НЕ 100%.',
    'BBB подсобка на 50-60% — должно быть ТЯЖЕЛО к концу, но выполнимо.',
    'Не пропускайте deload неделю.',
  ],
  expectedResults: '+2.5-5 кг к TM каждый цикл (4 недели). Медленный, но устойчивый прогресс годами.',
  progressionModel:
    'Волновая: Неделя 1 (3×5 @65-85%), Неделя 2 (3×3 @70-90%), Неделя 3 (5/3/1 @75-95%), Неделя 4 (Deload @40-60%). TM +2.5/5 кг каждый цикл.',
  deloadProtocol: 'Каждая 4-я неделя: 5/3/1 подходы без AMRAP, без BBB. Веса 40-60% TM.',
  customization: [
    'Заменить BBB на FSL (First Set Last) 5×5 для силы.',
    'Добавить jokers sets в хорошие дни.',
    'Подсобка: выбрать свой template (BBB, FSL, Triumvirate, etc).',
  ],
  weeks: [
    {
      week: 1,
      phase: 'accumulation',
      volumeMultiplier: 1.0,
      intensityMultiplier: 0.75,
      deload: false,
      days: [
        {
          day: 1,
          name: 'Overhead Press 5/3/1',
          focus: 'OHP + Upper',
          warmup: '3 ramp-up sets for OHP',
          exercises: [
            {
              name: 'OHP 5/3/1',
              sets: 3,
              reps: '5',
              rpe: 7.5,
              rir: 2.5,
              restSec: 120,
              notes: '65%×5, 75%×5, 85%×5+ (AMRAP)',
              progression: 'По 5/3/1 схеме',
            },
            {
              name: 'OHP BBB',
              sets: 5,
              reps: '10',
              rpe: 6,
              rir: 4,
              restSec: 90,
              notes: '50-60% TM',
              progression: '+2.5 кг каждый цикл',
            },
            {
              name: 'Pull-ups',
              sets: 5,
              reps: '10',
              rpe: 7,
              rir: 3,
              restSec: 90,
              notes: 'С весом или band',
              progression: '+1 повторение',
            },
          ],
          cooldown: 'Shoulder stretch + lat stretch',
        },
        {
          day: 2,
          name: 'Deadlift 5/3/1',
          focus: 'DL + Lower',
          warmup: '3 ramp-up sets',
          exercises: [
            {
              name: 'Deadlift 5/3/1',
              sets: 3,
              reps: '5',
              rpe: 7.5,
              rir: 2.5,
              restSec: 180,
              notes: '65%×5, 75%×5, 85%×5+',
              progression: 'По схеме',
            },
            {
              name: 'Deadlift BBB',
              sets: 5,
              reps: '10',
              rpe: 6,
              rir: 4,
              restSec: 120,
              notes: 'Или RDL 5×10',
              progression: '+2.5 кг',
            },
            {
              name: 'Hanging Leg Raise',
              sets: 5,
              reps: '10',
              rpe: 7,
              rir: 3,
              restSec: 60,
              notes: 'Медленно',
              progression: '+1 повторение',
            },
          ],
          cooldown: 'Hamstring + lower back stretch',
        },
        {
          day: 3,
          name: 'Bench Press 5/3/1',
          focus: 'BP + Upper',
          warmup: '3 ramp-up sets',
          exercises: [
            {
              name: 'Bench Press 5/3/1',
              sets: 3,
              reps: '5',
              rpe: 7.5,
              rir: 2.5,
              restSec: 120,
              notes: '65%×5, 75%×5, 85%×5+',
              progression: 'По схеме',
            },
            {
              name: 'Bench BBB',
              sets: 5,
              reps: '10',
              rpe: 6,
              rir: 4,
              restSec: 90,
              notes: '50-60% TM',
              progression: '+2.5 кг',
            },
            {
              name: 'DB Row',
              sets: 5,
              reps: '10',
              rpe: 7,
              rir: 3,
              restSec: 90,
              notes: 'Тяжело',
              progression: '+2.5 кг',
            },
          ],
          cooldown: 'Chest + shoulder stretch',
        },
        {
          day: 4,
          name: 'Squat 5/3/1',
          focus: 'Squat + Lower',
          warmup: '3 ramp-up sets',
          exercises: [
            {
              name: 'Squat 5/3/1',
              sets: 3,
              reps: '5',
              rpe: 7.5,
              rir: 2.5,
              restSec: 180,
              notes: '65%×5, 75%×5, 85%×5+',
              progression: 'По схеме',
            },
            {
              name: 'Squat BBB',
              sets: 5,
              reps: '10',
              rpe: 6,
              rir: 4,
              restSec: 120,
              notes: '50-60% TM. Тяжело морально.',
              progression: '+2.5 кг',
            },
            {
              name: 'Ab Wheel',
              sets: 5,
              reps: '10',
              rpe: 7,
              rir: 3,
              restSec: 60,
              notes: 'С колен',
              progression: '+1 повторение',
            },
          ],
          cooldown: 'Quad + hip flexor stretch',
        },
      ],
    },
    {
      week: 2,
      phase: 'accumulation',
      volumeMultiplier: 1.0,
      intensityMultiplier: 0.82,
      deload: false,
      days: [
        {
          day: 1,
          name: 'OHP 5/3/1',
          focus: 'OHP + Upper',
          warmup: '3 ramp-ups',
          exercises: [
            {
              name: 'OHP',
              sets: 3,
              reps: '3',
              rpe: 8,
              rir: 2,
              restSec: 120,
              notes: '70%×3, 80%×3, 90%×3+',
              progression: 'По схеме',
            },
            {
              name: 'OHP BBB',
              sets: 5,
              reps: '10',
              rpe: 6,
              rir: 4,
              restSec: 90,
              notes: '+2.5 кг от W1',
              progression: 'Прогрессия',
            },
            { name: 'Pull-ups', sets: 5, reps: '10', rpe: 7, rir: 3, restSec: 90, notes: '', progression: '+' },
          ],
          cooldown: 'Stretch',
        },
        {
          day: 2,
          name: 'DL 5/3/1',
          focus: 'DL + Lower',
          warmup: '3 ramp-ups',
          exercises: [
            {
              name: 'Deadlift',
              sets: 3,
              reps: '3',
              rpe: 8,
              rir: 2,
              restSec: 180,
              notes: '70%×3, 80%×3, 90%×3+',
              progression: 'По схеме',
            },
            { name: 'DL BBB', sets: 5, reps: '10', rpe: 6.5, rir: 3.5, restSec: 120, notes: '', progression: '+' },
            { name: 'Leg Raise', sets: 5, reps: '12', rpe: 7, rir: 3, restSec: 60, notes: '', progression: '+' },
          ],
          cooldown: 'Stretch',
        },
        {
          day: 3,
          name: 'BP 5/3/1',
          focus: 'BP + Upper',
          warmup: '3 ramp-ups',
          exercises: [
            {
              name: 'Bench',
              sets: 3,
              reps: '3',
              rpe: 8,
              rir: 2,
              restSec: 120,
              notes: '70%×3, 80%×3, 90%×3+',
              progression: 'По схеме',
            },
            { name: 'Bench BBB', sets: 5, reps: '10', rpe: 6.5, rir: 3.5, restSec: 90, notes: '', progression: '+' },
            { name: 'DB Row', sets: 5, reps: '10', rpe: 7.5, rir: 2.5, restSec: 90, notes: '', progression: '+' },
          ],
          cooldown: 'Stretch',
        },
        {
          day: 4,
          name: 'Squat 5/3/1',
          focus: 'Squat + Lower',
          warmup: '3 ramp-ups',
          exercises: [
            {
              name: 'Squat',
              sets: 3,
              reps: '3',
              rpe: 8,
              rir: 2,
              restSec: 180,
              notes: '70%×3, 80%×3, 90%×3+',
              progression: 'По схеме',
            },
            { name: 'Squat BBB', sets: 5, reps: '10', rpe: 6.5, rir: 3.5, restSec: 120, notes: '', progression: '+' },
            { name: 'Ab Wheel', sets: 5, reps: '12', rpe: 7, rir: 3, restSec: 60, notes: '', progression: '+' },
          ],
          cooldown: 'Stretch',
        },
      ],
    },
    {
      week: 3,
      phase: 'intensification',
      volumeMultiplier: 0.9,
      intensityMultiplier: 0.9,
      deload: false,
      days: [
        {
          day: 1,
          name: 'OHP 5/3/1',
          focus: 'OHP',
          warmup: '3 ramp-ups',
          exercises: [
            {
              name: 'OHP',
              sets: 3,
              reps: '5/3/1',
              rpe: 8.5,
              rir: 1.5,
              restSec: 150,
              notes: '75%×5, 85%×3, 95%×1+',
              progression: 'По схеме',
            },
            { name: 'OHP BBB', sets: 5, reps: '10', rpe: 7, rir: 3, restSec: 90, notes: '', progression: '+' },
            { name: 'Pull-ups', sets: 5, reps: '10', rpe: 7.5, rir: 2.5, restSec: 90, notes: '', progression: '+' },
          ],
          cooldown: 'Stretch',
        },
        {
          day: 2,
          name: 'DL 5/3/1',
          focus: 'DL',
          warmup: '3 ramp-ups',
          exercises: [
            {
              name: 'Deadlift',
              sets: 3,
              reps: '5/3/1',
              rpe: 9,
              rir: 1,
              restSec: 240,
              notes: '75%×5, 85%×3, 95%×1+',
              progression: 'По схеме',
            },
            { name: 'DL BBB', sets: 5, reps: '10', rpe: 7, rir: 3, restSec: 120, notes: '', progression: '+' },
            { name: 'Leg Raise', sets: 5, reps: '12', rpe: 7, rir: 3, restSec: 60, notes: '', progression: '+' },
          ],
          cooldown: 'Stretch',
        },
        {
          day: 3,
          name: 'BP 5/3/1',
          focus: 'BP',
          warmup: '3 ramp-ups',
          exercises: [
            {
              name: 'Bench',
              sets: 3,
              reps: '5/3/1',
              rpe: 8.5,
              rir: 1.5,
              restSec: 150,
              notes: '75%×5, 85%×3, 95%×1+',
              progression: 'По схеме',
            },
            { name: 'Bench BBB', sets: 5, reps: '10', rpe: 7, rir: 3, restSec: 90, notes: '', progression: '+' },
            { name: 'DB Row', sets: 5, reps: '10', rpe: 8, rir: 2, restSec: 90, notes: '', progression: '+' },
          ],
          cooldown: 'Stretch',
        },
        {
          day: 4,
          name: 'Squat 5/3/1',
          focus: 'Squat',
          warmup: '3 ramp-ups',
          exercises: [
            {
              name: 'Squat',
              sets: 3,
              reps: '5/3/1',
              rpe: 8.5,
              rir: 1.5,
              restSec: 240,
              notes: '75%×5, 85%×3, 95%×1+',
              progression: 'По схеме',
            },
            { name: 'Squat BBB', sets: 5, reps: '10', rpe: 7, rir: 3, restSec: 120, notes: '', progression: '+' },
            { name: 'Ab Wheel', sets: 5, reps: '12', rpe: 7, rir: 3, restSec: 60, notes: '', progression: '+' },
          ],
          cooldown: 'Stretch',
        },
      ],
    },
    {
      week: 4,
      phase: 'deload',
      volumeMultiplier: 0.5,
      intensityMultiplier: 0.5,
      deload: true,
      days: [
        {
          day: 1,
          name: 'OHP Deload',
          focus: 'Light',
          warmup: 'Light',
          exercises: [
            {
              name: 'OHP',
              sets: 3,
              reps: '5',
              rpe: 5,
              rir: 5,
              restSec: 60,
              notes: '40%×5, 50%×5, 60%×5. Без AMRAP.',
              progression: '',
            },
            { name: 'Pull-ups', sets: 3, reps: '8', rpe: 5, rir: 5, restSec: 60, notes: 'Easy', progression: '' },
          ],
          cooldown: 'Light stretch',
        },
        {
          day: 2,
          name: 'DL Deload',
          focus: 'Light',
          warmup: 'Light',
          exercises: [
            { name: 'Deadlift', sets: 3, reps: '5', rpe: 5, rir: 5, restSec: 120, notes: '40/50/60%', progression: '' },
            { name: 'Leg Raise', sets: 3, reps: '10', rpe: 5, rir: 5, restSec: 60, notes: 'Easy', progression: '' },
          ],
          cooldown: 'Stretch',
        },
        {
          day: 3,
          name: 'BP Deload',
          focus: 'Light',
          warmup: 'Light',
          exercises: [
            { name: 'Bench', sets: 3, reps: '5', rpe: 5, rir: 5, restSec: 60, notes: '40/50/60%', progression: '' },
            { name: 'DB Row', sets: 3, reps: '8', rpe: 5, rir: 5, restSec: 60, notes: 'Easy', progression: '' },
          ],
          cooldown: 'Stretch',
        },
        {
          day: 4,
          name: 'Squat Deload',
          focus: 'Light',
          warmup: 'Light',
          exercises: [
            { name: 'Squat', sets: 3, reps: '5', rpe: 5, rir: 5, restSec: 120, notes: '40/50/60%', progression: '' },
            { name: 'Ab Wheel', sets: 3, reps: '10', rpe: 5, rir: 5, restSec: 60, notes: 'Easy', progression: '' },
          ],
          cooldown: 'Stretch',
        },
      ],
    },
  ],
};

// ═══════════════════════════════════════════════════════════════════════════
// Program 3: Push/Pull/Legs 6-Day (Hypertrophy)
// ═══════════════════════════════════════════════════════════════════════════

const PPL_HYPERTROPHY: FullProgram = {
  id: 'ppl_hypertrophy',
  name: 'Push/Pull/Legs 6-Day Hypertrophy',
  author: 'Classic Bodybuilding',
  type: 'PPL 6x/week',
  goal: 'hypertrophy',
  direction: 'bodybuilding',
  level: 'intermediate',
  durationWeeks: 8,
  daysPerWeek: 6,
  sessionTimeMin: '60-75',
  description:
    'Классический бодибилдерский сплит. 2× частота на группу мышц в неделю. Push A/Pull A/Legs A — сила, Push B/Pull B/Legs B — гипертрофия/памп.',
  targetAudience: 'Средний уровень. Цель — мышечная масса. 6 дней в неделю.',
  equipmentNeeded: ['barbell', 'rack', 'bench', 'dumbbells', 'cable_machine', 'pull_up_bar', 'leg_press_machine'],
  warnings: [
    '6 дней — это много. Сон и питание должны быть на высоте.',
    'Следите за RPE. Push A и Legs A — тяжело. Push B и Pull B — средний вес, памп.',
    'При усталости: пропустите один день (сделайте PPL 5×/нед).',
  ],
  expectedResults: 'Хороший прирост мышечной массы при достаточном питании. Умеренный прирост силы.',
  progressionModel:
    'Double Progression: работайте в диапазоне повторений. Когда достигаете верха с RPE ≤8 — +2.5-5 кг, сброс повторений.',
  deloadProtocol: 'Каждую 8-ю неделю: 3 тренировки PPL ×1 с 60% весом.',
  customization: [
    'Push A/B: можно менять жим лёжа на жим гантелей.',
    'Legs A/B: чередовать присед и жим ногами.',
    'Добавить кардио 2-3×/нед по 20-30 мин.',
  ],
  weeks: [
    {
      week: 1,
      phase: 'accumulation',
      volumeMultiplier: 1.0,
      intensityMultiplier: 1.0,
      deload: false,
      days: [
        {
          day: 1,
          name: 'Push A (Strength)',
          focus: 'Chest + Shoulders + Triceps',
          warmup: 'Band pull-apart, arm circles, empty bar',
          exercises: [
            {
              name: 'Bench Press',
              sets: 4,
              reps: '5-8',
              rpe: 8,
              rir: 2,
              restSec: 150,
              notes: 'Тяжело. Прогрессия +2.5 кг',
              progression: '+2.5 кг когда 4×8 @RPE≤8',
            },
            {
              name: 'Incline DB Press',
              sets: 3,
              reps: '8-10',
              rpe: 7.5,
              rir: 2.5,
              restSec: 120,
              notes: 'Верх груди',
              progression: '+2.5 кг DB когда 3×10',
            },
            {
              name: 'OHP (Barbell)',
              sets: 3,
              reps: '6-8',
              rpe: 8,
              rir: 2,
              restSec: 120,
              notes: 'Тяжело',
              progression: '+1.25 кг',
            },
            {
              name: 'Lateral Raise',
              sets: 4,
              reps: '15-20',
              rpe: 6,
              rir: 4,
              restSec: 60,
              notes: 'Памп, легкий вес',
              progression: '+1 кг DB когда 4×20',
            },
            {
              name: 'Tricep Pushdown',
              sets: 3,
              reps: '12-15',
              rpe: 7,
              rir: 3,
              restSec: 60,
              notes: 'V-bar or rope',
              progression: '+2.5 кг',
            },
          ],
          cooldown: 'Chest doorway stretch, tricep stretch',
        },
        {
          day: 2,
          name: 'Pull A (Strength)',
          focus: 'Back + Biceps + Rear Delts',
          warmup: 'Band pull-apart, scapular activation',
          exercises: [
            {
              name: 'Deadlift',
              sets: 4,
              reps: '3-5',
              rpe: 8.5,
              rir: 1.5,
              restSec: 180,
              notes: 'Тяжело. Сила.',
              progression: '+5 кг',
            },
            {
              name: 'Barbell Row',
              sets: 4,
              reps: '6-8',
              rpe: 8,
              rir: 2,
              restSec: 120,
              notes: 'Средний вес, строго',
              progression: '+2.5 кг',
            },
            {
              name: 'Lat Pulldown',
              sets: 3,
              reps: '8-10',
              rpe: 7.5,
              rir: 2.5,
              restSec: 90,
              notes: 'Широкий хват',
              progression: '+2.5 кг',
            },
            {
              name: 'Face Pull',
              sets: 3,
              reps: '15',
              rpe: 6,
              rir: 4,
              restSec: 60,
              notes: 'Здоровье плеч',
              progression: '+2.5 кг',
            },
            {
              name: 'Barbell Curl',
              sets: 4,
              reps: '8-10',
              rpe: 7.5,
              rir: 2.5,
              restSec: 90,
              notes: 'Строго, без читинга',
              progression: '+2.5 кг',
            },
          ],
          cooldown: 'Lat stretch, bicep stretch',
        },
        {
          day: 3,
          name: 'Legs A (Squat Focus)',
          focus: 'Quads + Glutes + Calves',
          warmup: 'Leg swings, BW squats, empty bar',
          exercises: [
            {
              name: 'Back Squat',
              sets: 4,
              reps: '5-8',
              rpe: 8.5,
              rir: 1.5,
              restSec: 180,
              notes: 'Тяжело',
              progression: '+2.5 кг',
            },
            {
              name: 'RDL',
              sets: 3,
              reps: '8-10',
              rpe: 7.5,
              rir: 2.5,
              restSec: 150,
              notes: 'Hamstrings',
              progression: '+2.5 кг',
            },
            {
              name: 'Leg Press',
              sets: 3,
              reps: '10-12',
              rpe: 7,
              rir: 3,
              restSec: 120,
              notes: 'Объём',
              progression: '+5 кг',
            },
            {
              name: 'Walking Lunge',
              sets: 3,
              reps: '12/leg',
              rpe: 7,
              rir: 3,
              restSec: 90,
              notes: 'DBs',
              progression: '+2.5 кг DB',
            },
            {
              name: 'Calf Raise',
              sets: 5,
              reps: '15-20',
              rpe: 6,
              rir: 4,
              restSec: 45,
              notes: 'Памп',
              progression: '+5 кг',
            },
          ],
          cooldown: 'Quad stretch, hamstring stretch, foam roll',
        },
        {
          day: 4,
          name: 'Push B (Hypertrophy)',
          focus: 'Chest + Shoulders + Triceps',
          warmup: 'Band pull-apart, push-ups',
          exercises: [
            {
              name: 'Dumbbell Bench',
              sets: 4,
              reps: '10-12',
              rpe: 7.5,
              rir: 2.5,
              restSec: 90,
              notes: 'Глубже штанги',
              progression: '+2.5 кг DB',
            },
            {
              name: 'Cable Flye',
              sets: 3,
              reps: '12-15',
              rpe: 7,
              rir: 3,
              restSec: 60,
              notes: 'Изоляция, squeeze',
              progression: '+2.5 кг',
            },
            {
              name: 'Lateral Raise',
              sets: 4,
              reps: '15-20',
              rpe: 6,
              rir: 4,
              restSec: 45,
              notes: 'Drop set последний подход',
              progression: '+1 кг',
            },
            {
              name: 'Overhead Tricep Extension',
              sets: 3,
              reps: '12-15',
              rpe: 7,
              rir: 3,
              restSec: 60,
              notes: 'DB or cable',
              progression: '+2.5 кг',
            },
            {
              name: 'Dips (assisted if needed)',
              sets: 3,
              reps: 'MAX',
              rpe: 8,
              rir: 2,
              restSec: 90,
              notes: 'Добивка',
              progression: '+1 повторение',
            },
          ],
          cooldown: 'Stretch',
        },
        {
          day: 5,
          name: 'Pull B (Hypertrophy)',
          focus: 'Back + Biceps + Rear Delts',
          warmup: 'Band pull-apart, light rows',
          exercises: [
            {
              name: 'Pull-ups',
              sets: 4,
              reps: '8-12',
              rpe: 8,
              rir: 2,
              restSec: 120,
              notes: 'С весом если >12',
              progression: '+1.25 кг если >12',
            },
            {
              name: 'Seated Cable Row',
              sets: 4,
              reps: '10-12',
              rpe: 7.5,
              rir: 2.5,
              restSec: 90,
              notes: 'V-grip',
              progression: '+2.5 кг',
            },
            {
              name: 'Single Arm DB Row',
              sets: 3,
              reps: '10-12',
              rpe: 7,
              rir: 3,
              restSec: 60,
              notes: 'Тяжело, stretch',
              progression: '+2.5 кг DB',
            },
            {
              name: 'Rear Delt Flye',
              sets: 3,
              reps: '15',
              rpe: 7,
              rir: 3,
              restSec: 60,
              notes: 'Reverse pec deck или DB',
              progression: '+2.5 кг',
            },
            {
              name: 'Hammer Curl',
              sets: 4,
              reps: '12-15',
              rpe: 7,
              rir: 3,
              restSec: 60,
              notes: 'Памп',
              progression: '+2.5 кг DB',
            },
          ],
          cooldown: 'Stretch',
        },
        {
          day: 6,
          name: 'Legs B (Volume)',
          focus: 'Quads + Hams + Glutes',
          warmup: 'BW squats, leg swings',
          exercises: [
            {
              name: 'Front Squat',
              sets: 4,
              reps: '8-10',
              rpe: 7.5,
              rir: 2.5,
              restSec: 150,
              notes: 'Или Leg Press',
              progression: '+2.5 кг',
            },
            {
              name: 'Bulgarian Split Squat',
              sets: 3,
              reps: '10-12',
              rpe: 7,
              rir: 3,
              restSec: 90,
              notes: 'DBs',
              progression: '+2.5 кг DB',
            },
            {
              name: 'Hip Thrust',
              sets: 4,
              reps: '12-15',
              rpe: 7,
              rir: 3,
              restSec: 90,
              notes: 'Пауза вверху 2с',
              progression: '+5 кг',
            },
            {
              name: 'Leg Curl',
              sets: 3,
              reps: '12-15',
              rpe: 7,
              rir: 3,
              restSec: 60,
              notes: 'Изоляция',
              progression: '+2.5 кг',
            },
            { name: 'Calf Raise', sets: 5, reps: '15-20', rpe: 6, rir: 4, restSec: 45, notes: '', progression: '+' },
            {
              name: 'Plank',
              sets: 3,
              reps: '60 sec',
              rpe: 7,
              rir: 3,
              restSec: 60,
              notes: 'Финишер кора',
              progression: '+5 сек',
            },
          ],
          cooldown: 'Full lower body stretch + foam roll',
        },
      ],
    },
  ],
};

// ═══════════════════════════════════════════════════════════════════════════
// Program 4: Smolov Jr. (Bench/Squat Peaking)
// ═══════════════════════════════════════════════════════════════════════════

const SMOLOV_JR: FullProgram = {
  id: 'smolov_jr',
  name: 'Smolov Jr. (Bench Press Specialization)',
  author: 'Sergey Smolov',
  type: 'Specialization 4x/week',
  goal: 'peaking',
  direction: 'strength',
  level: 'advanced',
  durationWeeks: 3,
  daysPerWeek: 4,
  sessionTimeMin: '45-60',
  description:
    'Экстремальный 3-недельный цикл специализации для одного упражнения (жим лёжа или присед). +5-15 кг к 1RM за 3 недели. ТОЛЬКО для продвинутых.',
  targetAudience: 'Продвинутые атлеты (3+ года). PL-специализация. Только когда другие методы не работают.',
  equipmentNeeded: ['barbell', 'bench/rack', 'plates'],
  warnings: [
    'КРАЙНЕ высокий объём. Риск травмы реален.',
    'ТОЛЬКО ОДНО упражнение в фокусе. Всё остальное — минимально.',
    'Deload ОБЯЗАТЕЛЕН после цикла.',
    'Расчёт от 1RM с запасом (используйте 95% 1RM как базу).',
  ],
  expectedResults: '+5-15 кг к 1RM за 3 недели.',
  progressionModel:
    'Каждую неделю +5-10 кг ко всем рабочим весам. Неделя 1: 70-75%, Неделя 2: 75-80%, Неделя 3: 80-85%.',
  deloadProtocol: 'После цикла: 1-2 недели deload. Объём 30-40%, интенсивность 50-60%.',
  customization: [
    'Можно делать для приседа (заменить жим на присед).',
    'В подсобке: только лёгкая работа. Никаких отказных подходов.',
  ],
  weeks: [
    {
      week: 1,
      phase: 'peaking',
      volumeMultiplier: 1.3,
      intensityMultiplier: 0.72,
      deload: false,
      days: [
        {
          day: 1,
          name: 'Day 1',
          focus: 'Bench Press',
          warmup: 'Empty bar ×20, 40%×8, 50%×5, 60%×3',
          exercises: [
            {
              name: 'Bench Press',
              sets: 6,
              reps: '6',
              rpe: 7,
              rir: 3,
              restSec: 120,
              notes: '70% 1RM (база = 95% реального)',
              progression: 'По схеме',
            },
          ],
          cooldown: 'Light stretch, band pull-apart',
        },
        {
          day: 2,
          name: 'Day 2',
          focus: 'Bench Press',
          warmup: 'Empty ×20, ramp to working',
          exercises: [
            {
              name: 'Bench Press',
              sets: 7,
              reps: '5',
              rpe: 7.5,
              rir: 2.5,
              restSec: 120,
              notes: '75%',
              progression: 'По схеме',
            },
          ],
          cooldown: 'Stretch',
        },
        {
          day: 3,
          name: 'Day 3',
          focus: 'Bench Press',
          warmup: 'Empty ×20, ramp',
          exercises: [
            {
              name: 'Bench Press',
              sets: 8,
              reps: '4',
              rpe: 8,
              rir: 2,
              restSec: 150,
              notes: '80%',
              progression: 'По схеме',
            },
          ],
          cooldown: 'Stretch + ice shoulders if needed',
        },
        {
          day: 4,
          name: 'Day 4',
          focus: 'Bench Press',
          warmup: 'Empty ×20, ramp',
          exercises: [
            {
              name: 'Bench Press',
              sets: 10,
              reps: '3',
              rpe: 8.5,
              rir: 1.5,
              restSec: 150,
              notes: '85%',
              progression: 'По схеме',
            },
          ],
          cooldown: 'Extensive stretch, foam roll',
        },
      ],
    },
    {
      week: 2,
      phase: 'peaking',
      volumeMultiplier: 1.3,
      intensityMultiplier: 0.78,
      deload: false,
      days: [
        {
          day: 1,
          name: 'Day 1',
          focus: 'Bench',
          warmup: 'Ramp',
          exercises: [
            {
              name: 'Bench Press',
              sets: 6,
              reps: '6',
              rpe: 8,
              rir: 2,
              restSec: 120,
              notes: '+5-10 кг от W1',
              progression: '+10 кг',
            },
          ],
          cooldown: 'Stretch',
        },
        {
          day: 2,
          name: 'Day 2',
          focus: 'Bench',
          warmup: 'Ramp',
          exercises: [
            {
              name: 'Bench Press',
              sets: 7,
              reps: '5',
              rpe: 8,
              rir: 2,
              restSec: 120,
              notes: '+5-10 кг',
              progression: '+',
            },
          ],
          cooldown: 'Stretch',
        },
        {
          day: 3,
          name: 'Day 3',
          focus: 'Bench',
          warmup: 'Ramp',
          exercises: [
            {
              name: 'Bench Press',
              sets: 8,
              reps: '4',
              rpe: 8.5,
              rir: 1.5,
              restSec: 150,
              notes: '+5-10 кг',
              progression: '+',
            },
          ],
          cooldown: 'Stretch',
        },
        {
          day: 4,
          name: 'Day 4',
          focus: 'Bench',
          warmup: 'Ramp',
          exercises: [
            {
              name: 'Bench Press',
              sets: 10,
              reps: '3',
              rpe: 9,
              rir: 1,
              restSec: 150,
              notes: '+5-10 кг',
              progression: '+',
            },
          ],
          cooldown: 'Stretch',
        },
      ],
    },
    {
      week: 3,
      phase: 'peaking',
      volumeMultiplier: 1.3,
      intensityMultiplier: 0.84,
      deload: false,
      days: [
        {
          day: 1,
          name: 'Day 1',
          focus: 'Bench',
          warmup: 'Ramp',
          exercises: [
            {
              name: 'Bench Press',
              sets: 6,
              reps: '6',
              rpe: 8.5,
              rir: 1.5,
              restSec: 150,
              notes: '+5-10 кг',
              progression: '+',
            },
          ],
          cooldown: 'Stretch',
        },
        {
          day: 2,
          name: 'Day 2',
          focus: 'Bench',
          warmup: 'Ramp',
          exercises: [
            {
              name: 'Bench Press',
              sets: 7,
              reps: '5',
              rpe: 8.5,
              rir: 1.5,
              restSec: 150,
              notes: '+5-10 кг',
              progression: '+',
            },
          ],
          cooldown: 'Stretch',
        },
        {
          day: 3,
          name: 'Day 3',
          focus: 'Bench',
          warmup: 'Ramp',
          exercises: [
            {
              name: 'Bench Press',
              sets: 8,
              reps: '4',
              rpe: 9,
              rir: 1,
              restSec: 180,
              notes: '+5-10 кг',
              progression: '+',
            },
          ],
          cooldown: 'Stretch',
        },
        {
          day: 4,
          name: 'Day 4',
          focus: 'Bench',
          warmup: 'Ramp',
          exercises: [
            {
              name: 'Bench Press',
              sets: 10,
              reps: '3',
              rpe: 9.5,
              rir: 0.5,
              restSec: 180,
              notes: '+5-10 кг. Последний день!',
              progression: '+',
            },
          ],
          cooldown: 'Поздравляем! Теперь deload 1-2 недели.',
        },
      ],
    },
  ],
};

// ═══════════════════════════════════════════════════════════════════════════
// Export
// ═══════════════════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════════════════
// BB-AUTO: 16 базовых шаблонов полного цикла (D-03, 2026-12-21)
// Не авторские программы тренеров: детерминированные шаблоны проекта на основе
// базовых принципов (практика/эвристика; см. bb-evidence-registry).
// ═══════════════════════════════════════════════════════════════════════════

function libExName(re: RegExp, fallback: string): string {
  const found = (EXERCISE_CATALOG as any[]).find((x) => re.test(String(x?.name || '')));
  return found ? String(found.name) : fallback;
}

const LEX = {
  bench: libExName(/жим.*штанг.*лёж/i, 'Жим штанги лёжа'),
  incDb: libExName(/жим.*гантел.*наклонн/i, 'Жим гантелей на наклонной (30°)'),
  flyDb: libExName(/разводк.*гантел.*лёжа/i, 'Разводка гантелей лёжа'),
  pullUpper: libExName(/тяга верхнего блока широким/i, 'Тяга верхнего блока широким хватом'),
  rowBarbell: libExName(/тяга штанги в наклоне/i, 'Тяга штанги в наклоне (прямой хват)'),
  rowDb: libExName(/тяга гантели в наклоне одной/i, 'Тяга гантели в наклоне одной рукой'),
  hackSquat: libExName(/гакк-присед/i, 'Гакк-приседания'),
  rdl: libExName(/румынская тяга/i, 'Румынская тяга'),
  legExt: libExName(/разгибани[ея] ног.*тренаж/i, 'Разгибания ног в тренажёре'),
  legCurl: libExName(/сгибания ног.*лёжа/i, 'Сгибания ног в тренажёре лёжа'),
  hipThrust: libExName(/ягодичный мост/i, 'Ягодичный мост со штангой'),
  calf: libExName(/подъ[её]м.*носки стоя/i, 'Подъёмы на носки стоя'),
  ohpDb: libExName(/жим гантелей сидя/i, 'Жим гантелей сидя'),
  latRaise: libExName(/махи гантелями в стороны/i, 'Махи гантелями в стороны'),
  tricep: libExName(/французский жим.*лёжа/i, 'Французский жим лёжа (EZ-гриф)'),
  curlInc: libExName(/подъ[её]м гантелей на наклонной/i, 'Подъём гантелей на наклонной скамье'),
  crunch: libExName(/скручивания.*верхнем блоке/i, 'Скручивания в верхнем блоке'),
  pullup: libExName(/подтягиван/i, 'Подтягивания'),
  gluteKick: libExName(/отведение ноги назад в блоке/i, 'Отведение ноги назад в блоке (кикбэк)'),
  rearFly: libExName(/задн.*дельт|разведени.*задн/i, 'Задняя дельта (махи в наклоне)'),
};

type LibExSpec = [string, number, string, number, number]; // name, sets, reps, rir, restSec
type LibDayTemplate = { name: string; focus: string; ex: LibExSpec[] };

const LIB_DAYS: Record<string, LibDayTemplate> = {
  upper: {
    name: 'Верх тела',
    focus: 'Грудь/спина/плечи/руки',
    ex: [
      [LEX.bench, 4, '6-8', 2, 150],
      [LEX.rowBarbell, 4, '6-8', 2, 150],
      [LEX.incDb, 3, '8-12', 2, 120],
      [LEX.pullUpper, 3, '8-12', 2, 120],
      [LEX.latRaise, 3, '12-15', 1, 90],
      [LEX.curlInc, 3, '10-12', 2, 90],
      [LEX.tricep, 3, '10-12', 2, 90],
    ],
  },
  lower: {
    name: 'Низ тела',
    focus: 'Квадрицепс/хамстринги/ягодицы/икры',
    ex: [
      [LEX.hackSquat, 4, '6-8', 2, 150],
      [LEX.rdl, 3, '8-10', 2, 150],
      [LEX.legExt, 3, '10-12', 2, 90],
      [LEX.legCurl, 3, '10-12', 2, 90],
      [LEX.hipThrust, 3, '8-12', 2, 120],
      [LEX.calf, 4, '12-15', 1, 60],
      [LEX.crunch, 3, '12-15', 2, 60],
    ],
  },
  push: {
    name: 'Push',
    focus: 'Грудь/дельты/трицепс',
    ex: [
      [LEX.bench, 4, '6-8', 2, 150],
      [LEX.incDb, 3, '8-12', 2, 120],
      [LEX.flyDb, 3, '12-15', 2, 90],
      [LEX.ohpDb, 3, '8-12', 2, 120],
      [LEX.latRaise, 3, '12-15', 1, 90],
      [LEX.tricep, 3, '10-12', 2, 90],
    ],
  },
  pull: {
    name: 'Pull',
    focus: 'Спина/бицепс/задняя дельта',
    ex: [
      [LEX.pullup, 3, '6-10', 2, 150],
      [LEX.rowBarbell, 4, '6-8', 2, 150],
      [LEX.rowDb, 3, '8-12', 2, 120],
      [LEX.pullUpper, 3, '10-12', 2, 90],
      [LEX.rearFly, 3, '12-15', 2, 60],
      [LEX.curlInc, 3, '10-12', 2, 90],
    ],
  },
  legs: {
    name: 'Ноги',
    focus: 'Квадрицепс/хамстринги/ягодицы/икры',
    ex: [
      [LEX.hackSquat, 4, '6-8', 2, 150],
      [LEX.rdl, 4, '8-10', 2, 150],
      [LEX.legExt, 3, '10-12', 2, 90],
      [LEX.legCurl, 3, '10-12', 2, 90],
      [LEX.hipThrust, 3, '8-12', 2, 120],
      [LEX.calf, 4, '12-15', 1, 60],
    ],
  },
  full: {
    name: 'Всё тело',
    focus: 'Всё тело',
    ex: [
      [LEX.hackSquat, 3, '6-8', 2, 150],
      [LEX.bench, 3, '6-8', 2, 150],
      [LEX.rowBarbell, 3, '8-12', 2, 120],
      [LEX.ohpDb, 2, '10-12', 2, 90],
      [LEX.hipThrust, 2, '10-12', 2, 90],
      [LEX.crunch, 2, '12-15', 2, 60],
    ],
  },
  chest: {
    name: 'Грудь',
    focus: 'Грудь/трицепс',
    ex: [
      [LEX.bench, 4, '6-8', 2, 150],
      [LEX.incDb, 4, '8-12', 2, 120],
      [LEX.flyDb, 3, '12-15', 2, 90],
      [LEX.tricep, 3, '10-12', 2, 90],
    ],
  },
  back: {
    name: 'Спина',
    focus: 'Спина/бицепс',
    ex: [
      [LEX.pullup, 3, '6-10', 2, 150],
      [LEX.rowBarbell, 4, '8-12', 2, 150],
      [LEX.rowDb, 3, '8-12', 2, 120],
      [LEX.pullUpper, 3, '10-12', 2, 90],
      [LEX.curlInc, 3, '10-12', 2, 90],
    ],
  },
  shoulders: {
    name: 'Плечи',
    focus: 'Дельты/трапеции',
    ex: [
      [LEX.ohpDb, 4, '8-12', 2, 120],
      [LEX.latRaise, 4, '12-15', 1, 90],
      [LEX.rearFly, 3, '12-15', 2, 60],
      [LEX.rowDb, 2, '10-12', 2, 90],
      [LEX.crunch, 2, '12-15', 2, 60],
    ],
  },
  arms: {
    name: 'Руки',
    focus: 'Бицепс/трицепс',
    ex: [
      [LEX.curlInc, 4, '8-12', 2, 90],
      [LEX.tricep, 4, '8-12', 2, 90],
      [LEX.pullUpper, 2, '10-12', 2, 90],
      [LEX.latRaise, 2, '12-15', 2, 60],
    ],
  },
  gluteLower: {
    name: 'Низ + ягодицы',
    focus: 'Ягодицы/хамстринги/квадрицепс',
    ex: [
      [LEX.hipThrust, 4, '8-12', 2, 120],
      [LEX.hackSquat, 3, '8-12', 2, 150],
      [LEX.rdl, 3, '8-10', 2, 150],
      [LEX.legCurl, 3, '10-12', 2, 90],
      [LEX.gluteKick, 3, '12-15', 2, 60],
      [LEX.crunch, 3, '12-15', 2, 60],
    ],
  },
};

interface BBProgramSpec {
  id: string;
  name: string;
  level: 'beginner' | 'intermediate' | 'advanced';
  days: number;
  weeks: number;
  dayKeys: string[];
  description: string;
  targetAudience: string;
  goalText: string;
}

const BB_PROGRAM_SPECS: BBProgramSpec[] = [
  {
    id: 'bb_ul4_base',
    name: 'Верх/Низ 4 дня — база',
    level: 'intermediate',
    days: 4,
    weeks: 8,
    dayKeys: ['upper', 'lower', 'upper', 'lower'],
    goalText: 'масса и техника',
    description: 'Сбалансированный Upper/Lower 4 дня: 2× верх и 2× низ в неделю, база + изоляция, двойная прогрессия.',
    targetAudience: 'Средний уровень, 1–3 года тренировок.',
  },
  {
    id: 'bb_ppl6_hypertrophy',
    name: 'PPL 6 дней — гипертрофия',
    level: 'advanced',
    days: 6,
    weeks: 8,
    dayKeys: ['push', 'pull', 'legs', 'push', 'pull', 'legs'],
    goalText: 'гипертрофия',
    description: 'Push/Pull/Legs дважды в неделю: высокий недельный объём, RIR 1–2, делод на последней неделе.',
    targetAudience: 'Продвинутые (3+ года), много времени на тренировки.',
  },
  {
    id: 'bb_fullbody3_start',
    name: 'Full Body 3 дня — старт',
    level: 'beginner',
    days: 3,
    weeks: 8,
    dayKeys: ['full', 'full', 'full'],
    goalText: 'новичок: сила и техника',
    description: 'Три полнотельные сессии в неделю: мало упражнений, много техники, линейный рост повторов/веса.',
    targetAudience: 'Новички (0–12 месяцев).',
  },
  {
    id: 'bb_bro5_split',
    name: 'Bro Split 5 дней',
    level: 'intermediate',
    days: 5,
    weeks: 10,
    dayKeys: ['chest', 'back', 'legs', 'shoulders', 'arms'],
    goalText: 'объём по группам',
    description: 'Классический сплит «одна группа в день»: грудь/спина/ноги/плечи/руки, 5 тренировок в неделю.',
    targetAudience: 'Средний уровень, любит одну группу за тренировку.',
  },
  {
    id: 'bb_arnold6_split',
    name: 'Arnold Split 6 дней (верх/низ-пары)',
    level: 'advanced',
    days: 6,
    weeks: 8,
    dayKeys: ['chest', 'back', 'legs', 'shoulders', 'arms', 'upper'],
    goalText: 'высокий объём',
    description: '6 дней: грудь+спина, ноги, плечи+руки с повторами — практика золотой эры без обещаний «секрета».',
    targetAudience: 'Продвинутые с высоким восстановлением.',
  },
  {
    id: 'bb_phul4_power',
    name: 'PHUL 4 дня: сила + гипертрофия',
    level: 'intermediate',
    days: 4,
    weeks: 12,
    dayKeys: ['upper', 'lower', 'upper', 'lower'],
    goalText: 'сила+масса',
    description: 'Power/Hypertrophy Upper/Lower: 2 тяжёлых дня (6–8) и 2 объёмных (8–12), двойная прогрессия.',
    targetAudience: 'Средний уровень, хочет и силу, и массу.',
  },
  {
    id: 'bb_pushpull4',
    name: 'Push/Pull 4 дня',
    level: 'intermediate',
    days: 4,
    weeks: 8,
    dayKeys: ['push', 'pull', 'push', 'pull'],
    goalText: 'грудь/спина/плечи/руки',
    description: 'Верх тела в формате Push/Pull 2× в неделю: 4 сессии, без отдельного дня ног (добавьте по желанию).',
    targetAudience: 'Средний уровень с акцентом на верх.',
  },
  {
    id: 'bb_torsolimb4',
    name: 'Torso/Limb 4 дня',
    level: 'advanced',
    days: 4,
    weeks: 10,
    dayKeys: ['upper', 'legs', 'upper', 'legs'],
    goalText: 'торс/конечности',
    description: 'Чередование торса (2×) и ног (2×) с акцентом на базовые и изоляцию.',
    targetAudience: 'Продвинутые.',
  },
  {
    id: 'bb_women_glute4',
    name: 'Женская программа: ягодицы + верх 4 дня',
    level: 'beginner',
    days: 4,
    weeks: 8,
    dayKeys: ['gluteLower', 'upper', 'gluteLower', 'upper'],
    goalText: 'ягодицы + верх',
    description: 'Два дня низа с акцентом на ягодицы (мост, тяга, кикбэк) и два дня верха; умеренный объём.',
    targetAudience: 'Женщины-новички/средние, цель — форма и тонус.',
  },
  {
    id: 'bb_women_ul4',
    name: 'Женская программа: Верх/Низ 4 дня',
    level: 'intermediate',
    days: 4,
    weeks: 8,
    dayKeys: ['lower', 'upper', 'gluteLower', 'upper'],
    goalText: 'рекомпозиция/тонус',
    description: 'Верх/Низ 4 дня с ягодичным акцентом; прогрессия по повторениям в диапазонах 8–15.',
    targetAudience: 'Женщины-средние.',
  },
  {
    id: 'bb_cut_fullbody4',
    name: 'Сушка: Full Body 4 дня',
    level: 'intermediate',
    days: 4,
    weeks: 8,
    dayKeys: ['full', 'upper', 'full', 'lower'],
    goalText: 'сохранение мышц в дефиците',
    description: '4 дня на всё тело/верх/низ в дефиците калорий: объём ближе к MEV, делод на последней неделе.',
    targetAudience: 'Средний уровень, цель — сушка.',
  },
  {
    id: 'bb_recomp_ul4',
    name: 'Рекомпозиция: Верх/Низ 4 дня',
    level: 'intermediate',
    days: 4,
    weeks: 10,
    dayKeys: ['upper', 'lower', 'upper', 'lower'],
    goalText: 'рекомпозиция',
    description: 'Upper/Lower 4 дня для рекомпозиции: 6–12 повторов, RIR 1–2, акцент на прогрессии.',
    targetAudience: 'Средний уровень, рекомпозиция.',
  },
  {
    id: 'bb_beginner_ul3',
    name: 'Новичок: Верх/Низ/FullBody 3 дня',
    level: 'beginner',
    days: 3,
    weeks: 8,
    dayKeys: ['upper', 'lower', 'full'],
    goalText: 'старт без перегруза',
    description: 'Три дня: верх, низ, всё тело; простая техника и умеренный объём для уверенного старта.',
    targetAudience: 'Новички.',
  },
  {
    id: 'bb_arm_spec4',
    name: 'Специализация: руки 4 дня',
    level: 'intermediate',
    days: 4,
    weeks: 6,
    dayKeys: ['arms', 'upper', 'arms', 'lower'],
    goalText: 'акцент на руки',
    description: '6-недельный блок с акцентом на руки (2 дня рук + верх/низ); остальные группы поддерживаются.',
    targetAudience: 'Средний уровень, отстающие руки.',
  },
  {
    id: 'bb_shoulder_spec4',
    name: 'Специализация: плечи 4 дня',
    level: 'advanced',
    days: 4,
    weeks: 6,
    dayKeys: ['shoulders', 'pull', 'shoulders', 'legs'],
    goalText: 'акцент на плечи',
    description: '6-недельный блок: 2 дня плеч + тяга + ноги; контроль объёма через RIR.',
    targetAudience: 'Продвинутые, отстающие дельты.',
  },
  {
    id: 'bb_leg_spec4',
    name: 'Специализация: ноги 4 дня',
    level: 'intermediate',
    days: 4,
    weeks: 6,
    dayKeys: ['legs', 'upper', 'gluteLower', 'upper'],
    goalText: 'акцент на ноги',
    description: '6-недельный блок: 2 дня ног/ягодиц + 2 дня верха; следите за восстановлением.',
    targetAudience: 'Средний уровень, отстающие ноги.',
  },
];

function buildBBTemplateProgram(spec: BBProgramSpec): FullProgram {
  const days: ProgramDay[] = [];
  for (let d = 0; d < spec.days; d++) {
    const tpl = LIB_DAYS[spec.dayKeys[d % spec.dayKeys.length]] || LIB_DAYS.full;
    days.push({
      day: d + 1,
      name: `День ${d + 1}: ${tpl.name}`,
      focus: tpl.focus,
      warmup: '5–8 мин: суставная разминка + 2–3 подводящих подхода под первое упражнение.',
      exercises: tpl.ex.map(([name, sets, reps, rir, restSec]) => ({
        name,
        sets,
        reps,
        rpe: Math.max(6, 10 - rir),
        rir,
        restSec,
        notes: 'RIR-ориентир; техника в приоритете, без отказа в первых неделях.',
        progression: 'Двойная прогрессия: +1 повтор до верхней границы → +минимальный шаг веса.',
      })),
      cooldown: '5 мин: снижение ЧСС, растяжка целевых мышц.',
    });
  }
  const weeks: ProgramWeek[] = [];
  for (let w = 1; w <= spec.weeks; w++) {
    const deload = w === spec.weeks;
    const phase = deload ? 'deload' : w <= Math.ceil(spec.weeks / 2) ? 'accumulation' : 'intensification';
    weeks.push({
      week: w,
      phase,
      volumeMultiplier: deload ? 0.6 : phase === 'accumulation' ? 1.0 : 1.05,
      intensityMultiplier: deload ? 0.7 : phase === 'accumulation' ? 0.9 : 1.0,
      deload,
      days: days.map((day) => ({
        ...day,
        exercises: day.exercises.map((ex) => ({
          ...ex,
          sets: deload ? Math.max(2, ex.sets - 1) : ex.sets,
        })),
      })),
    });
  }
  return {
    id: spec.id,
    name: spec.name,
    author: 'ББ-Авто (шаблон проекта)',
    type: `${spec.days} дня/нед`,
    goal: 'hypertrophy',
    direction: 'bodybuilding',
    level: spec.level,
    durationWeeks: spec.weeks,
    daysPerWeek: spec.days,
    sessionTimeMin: '45-70',
    description: `${spec.description} Цель: ${spec.goalText}. Шаблон проекта (практика/эвристика), не авторская программа тренера.`,
    targetAudience: spec.targetAudience,
    equipmentNeeded: ['barbell', 'dumbbell', 'cable', 'machine', 'bodyweight'],
    weeks,
    progressionModel:
      'Двойная прогрессия по повторениям и весу; последняя неделя — делод (объём ×0.6, интенсивность ×0.7).',
    deloadProtocol: 'Последняя неделя цикла: −1 сет на упражнение, веса 70%, RIR выше на 1–2.',
    customization: [
      'Замените упражнения на доступные по оборудованию через шаг «Веса/Замена».',
      'Для сушки/рекомпозиции используйте цель cut/recomp в ББ-авто.',
      'При травмах включите фильтры травм/мобильности — движок заменит упражнения.',
    ],
    warnings: [
      'Это базовый шаблон проекта: прогрессируйте постепенно и следите за восстановлением.',
      'MEV/MAV/MRV и делод — практические эвристики, не медицинские нормы.',
      'При боли/заболеваниях обратитесь к специалисту.',
    ],
    expectedResults:
      'Рост силы и мышечной массы при систематическом тренинге и адекватном питании; индивидуальный ответ различается.',
  };
}

export const BB_TEMPLATE_PROGRAMS: FullProgram[] = BB_PROGRAM_SPECS.map(buildBBTemplateProgram);

export const FULL_PROGRAM_LIBRARY: FullProgram[] = [
  STARTING_STRENGTH,
  FIVE_THREE_ONE_BBB,
  PPL_HYPERTROPHY,
  SMOLOV_JR,
  ...BB_TEMPLATE_PROGRAMS,
];

// Нормализация имён упражнений программ на русский язык (для всех экранов)
import { normalizeProgramLibraryNames } from './exercise-name-translate';
normalizeProgramLibraryNames(FULL_PROGRAM_LIBRARY as any[]);

export function getProgramById(id: string): FullProgram | undefined {
  return FULL_PROGRAM_LIBRARY.find((p) => p.id === id);
}

export function getProgramsByLevel(level: string): FullProgram[] {
  return FULL_PROGRAM_LIBRARY.filter((p) => p.level === level);
}

export function getProgramsByGoal(goal: string): FullProgram[] {
  return FULL_PROGRAM_LIBRARY.filter((p) => p.goal === goal);
}

export function getAllPrograms(): FullProgram[] {
  return FULL_PROGRAM_LIBRARY;
}

export function getBeginnerPrograms(): FullProgram[] {
  return FULL_PROGRAM_LIBRARY.filter((p) => p.level === 'beginner');
}

export function getProgramNames(): string[] {
  return FULL_PROGRAM_LIBRARY.map((p) => p.name);
}
