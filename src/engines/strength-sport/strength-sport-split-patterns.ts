/**
 * strength-sport-split-patterns.ts — сплиты для ТА/стронга (как bb-split-patterns).
 * Ротация 7 дней, характер тяж/памп/лёг, sessionTag — доменные.
 */
import type { StrengthSportMode } from './strength-sport.types';
import { hasSpecialtyEquipment } from './strength-sport-pool.engine';

export type SlotKind = 'тренировка' | 'отдых';
export interface ScheduleDay {
  kind: SlotKind;
  character: 'тяж' | 'памп' | 'лёг' | null;
  sessionTag?: string;
}

export interface StrengthSportPattern {
  id: string;
  name: string;
  mode: StrengthSportMode | 'any';
  rotationDays: number;
  sessionsPerRotation: number;
  schedule: ScheduleDay[];
  level: string[];
  description: string;
}

export const STRENGTH_SPORT_PATTERNS: StrengthSportPattern[] = [
  // ——— WEIGHTLIFTING ———
  {
    id: 'wl_3',
    name: 'ТА 3×/нед — база',
    mode: 'weightlifting',
    rotationDays: 7,
    sessionsPerRotation: 3,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'snatch_day' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'clean_day' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'strength_day' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['beginner', 'intermediate', 'advanced', 'enhanced'],
    description: 'Рывок → Толчок → Присед+Тяги. Классика 3×/нед для совместимости с внезальной нагрузкой.',
  },
  {
    id: 'wl_2',
    name: 'ТА 2×/нед — минимум',
    mode: 'weightlifting',
    rotationDays: 7,
    sessionsPerRotation: 2,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'snatch_day' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'clean_day' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['beginner', 'intermediate', 'advanced', 'enhanced'],
    description: 'Минимум 2×/нед: рывок+присед / толчок+фронт-присед. Для новичка и высокой внезальной нагрузки.',
  },
  {
    id: 'wl_4',
    name: 'ТА 4×/нед — расширенный',
    mode: 'weightlifting',
    rotationDays: 7,
    sessionsPerRotation: 4,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'snatch_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'clean_day' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'strength_day' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'technique_day' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['intermediate', 'advanced', 'enhanced'],
    description: 'Рывок / Толчок / Присед-тяж / Техника-памп (50-70%).',
  },
  {
    id: 'wl_5',
    name: 'ТА 5×/нед — частота',
    mode: 'weightlifting',
    rotationDays: 7,
    sessionsPerRotation: 5,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'snatch_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'clean_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'strength_day' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'technique_day' },
      { kind: 'тренировка', character: 'лёг', sessionTag: 'pull_day' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['advanced', 'enhanced'],
    description: 'Высокая частота: 2 тяж классики + сила + техника + тяги.',
  },
  {
    id: 'wl_6',
    name: 'ТА 6×/нед — сборная',
    mode: 'weightlifting',
    rotationDays: 7,
    sessionsPerRotation: 6,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'snatch_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'clean_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'strength_day' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'technique_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'pull_day' },
      { kind: 'тренировка', character: 'лёг', sessionTag: 'accessory_day' },
      { kind: 'отдых', character: null },
    ],
    level: ['enhanced'],
    description: '6×/нед только для высокой восстанавливаемости. Не ставить при outside high.',
  },
  // ——— STRONGMAN ———
  {
    id: 'sm_3',
    name: 'Стронг 3×/нед — база',
    mode: 'strongman',
    rotationDays: 7,
    sessionsPerRotation: 3,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'overhead_day' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'deadlift_day' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'event_day' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['beginner', 'intermediate', 'advanced', 'enhanced'],
    description: 'Жим стоя/лог → Тяга/присед → Ивенты (фермер/йок/камни).',
  },
  {
    id: 'sm_4',
    name: 'Стронг 4×/нед — объём',
    mode: 'strongman',
    rotationDays: 7,
    sessionsPerRotation: 4,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'overhead_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'deadlift_day' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'squat_day' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'event_day' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['intermediate', 'advanced', 'enhanced'],
    description: 'Лог → Тяга → Присед → Ивенты-памп.',
  },
  {
    id: 'sm_2',
    name: 'Стронг 2×/нед — минимум',
    mode: 'strongman',
    rotationDays: 7,
    sessionsPerRotation: 2,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'overhead_day' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'deadlift_day' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['beginner', 'intermediate', 'advanced', 'enhanced'],
    description: 'Минимум для совместимости с field-работой. Ивенты — по возможности в deadlift_day.',
  },
  {
    // PRO: 5-дневный стронг раньше НЕ имел паттерна — recommendStrengthSportPattern
    // молча отдавал sm_4 и план выдавал 4 сессии при просьбе 5 (UI врал «5×/нед»).
    // Отдельный overhead-день (лог/аксель) — самая отстающая дисциплина SM (Winwood 2018).
    id: 'sm_5',
    name: 'Стронг 5×/нед — объём + жим',
    mode: 'strongman',
    rotationDays: 7,
    sessionsPerRotation: 5,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'overhead_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'deadlift_day' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'squat_day' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'event_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'overhead_day' },
      { kind: 'отдых', character: null },
    ],
    level: ['advanced', 'enhanced'],
    description: 'Лог/Тяга/Присед/Ивенты + второй overhead — частота над головой под соревнование.',
  },
  {
    // PRO: 6-дневный (сессия «лёг» в конце недели — восстановление перед выходным)
    id: 'sm_6',
    name: 'Стронг 6×/нед — максимум частоты',
    mode: 'strongman',
    rotationDays: 7,
    sessionsPerRotation: 6,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'overhead_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'deadlift_day' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'squat_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'overhead_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'event_day' },
      { kind: 'тренировка', character: 'лёг', sessionTag: 'accessory_day' },
      { kind: 'отдых', character: null },
    ],
    level: ['enhanced'],
    description: 'Только восстанавливаемость: 2 overhead + тяга + присед-памп + ивенты + тех/восстановление.',
  },
  // ——— HYBRID ———
  {
    // 2 дня: минимум для гибрида (высокая внезальная нагрузка / новичок).
    // Раньше паттерна на 2 дня не было, и recommendStrengthSportPattern отдавал
    // hyb_3 → слайдер «2×» молча давал 3 сессии.
    id: 'hyb_2',
    name: 'Гибрид 2×/нед — минимум',
    mode: 'hybrid',
    rotationDays: 7,
    sessionsPerRotation: 2,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'oly_day' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'event_day' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['beginner', 'intermediate', 'advanced', 'enhanced'],
    description: '2×/нед: олимпийка+сила / стронг-ивенты. Минимум при высокой внешней нагрузке.',
  },
  {
    id: 'hyb_3',
    name: 'Гибрид 3×/нед',
    mode: 'hybrid',
    rotationDays: 7,
    sessionsPerRotation: 3,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'oly_day' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'strength_day' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'event_day' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['intermediate', 'advanced', 'enhanced'],
    description: 'Олимпийка → Сила → Стронг-ивенты. Без спец-снарядов — замены.',
  },
  {
    id: 'hyb_4',
    name: 'Гибрид 4×/нед',
    mode: 'hybrid',
    rotationDays: 7,
    sessionsPerRotation: 4,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'snatch_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'clean_day' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'squat_day' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'event_day' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['intermediate', 'advanced', 'enhanced'],
    description: 'Рывок / Толчок / Присед / Ивенты.',
  },
  {
    // PRO: паритет — гибридный режим тоже должен уметь 5-6 дней (иначе молча даёт 4).
    id: 'hyb_5',
    name: 'Гибрид 5×/нед',
    mode: 'hybrid',
    rotationDays: 7,
    sessionsPerRotation: 5,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'snatch_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'clean_day' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'squat_day' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'event_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'technique_day' },
      { kind: 'отдых', character: null },
    ],
    level: ['advanced', 'enhanced'],
    description: 'Рывок / Толчок / Присед / Ивенты + техника.',
  },
  {
    id: 'hyb_6',
    name: 'Гибрид 6×/нед',
    mode: 'hybrid',
    rotationDays: 7,
    sessionsPerRotation: 6,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'snatch_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'clean_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'squat_day' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'event_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'pull_day' },
      { kind: 'тренировка', character: 'лёг', sessionTag: 'accessory_day' },
      { kind: 'отдых', character: null },
    ],
    level: ['enhanced'],
    description: 'Максимальная частота ТА + ивенты. Только при восстановлении.',
  },
  // ——— ROLLING (как BB 3/1) ———
  {
    id: 'wl_rolling_3_1',
    name: 'ТА Rolling 3/1',
    mode: 'weightlifting',
    rotationDays: 4,
    sessionsPerRotation: 3,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'snatch_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'clean_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'strength_day' },
      { kind: 'отдых', character: null },
    ],
    level: ['intermediate', 'advanced', 'enhanced'],
    description: 'Rolling 3/1: 3 тяж → 1 отдых → циклом, без привязки к неделе.',
  },
  {
    id: 'sm_rolling_3_1',
    name: 'Стронг Rolling 3/1',
    mode: 'strongman',
    rotationDays: 4,
    sessionsPerRotation: 3,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'overhead_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'deadlift_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'event_day' },
      { kind: 'отдых', character: null },
    ],
    level: ['intermediate', 'advanced', 'enhanced'],
    description: 'Rolling 3/1 для стронга — ивенты каждые 4 дня.',
  },
  // ——— W2C / PAR-1: +12 паттернов (ТА 4, стронг 4, гибрид 4) ———
  // Уровни — подмножества существующих паттернов того же числа дней, чтобы
  // recommendStrengthSportPattern сохранял прежних победителей при равенстве.
  {
    id: 'wl_3_tech',
    name: 'ТА 3×/нед — техника-новичок',
    mode: 'weightlifting',
    rotationDays: 7,
    sessionsPerRotation: 3,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'snatch_day' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'clean_day' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'technique_day' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['beginner'],
    description:
      '3×/нед: рывок / взятие+толчок / техника-памп; новичок, без максимумов. Дни и теги задают сплит, упражнения подбирает пул по тегу.',
  },
  {
    id: 'wl_4_split',
    name: 'ТА 4×/нед — классика+сила',
    mode: 'weightlifting',
    rotationDays: 7,
    sessionsPerRotation: 4,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'snatch_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'clean_day' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'strength_day' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'pull_day' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['intermediate', 'advanced'],
    description:
      '4×/нед: рывок / толчок / присед-тяж / тяги-объём; отдых в середине недели. Упражнения выбираются пулом по тегу дня.',
  },
  {
    id: 'wl_5_peak_rot',
    name: 'ТА 5×/нед — пик-техника',
    mode: 'weightlifting',
    rotationDays: 7,
    sessionsPerRotation: 5,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'snatch_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'clean_day' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'strength_day' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'technique_day' },
      { kind: 'тренировка', character: 'лёг', sessionTag: 'pull_day' },
      { kind: 'отдых', character: null },
    ],
    level: ['advanced', 'enhanced'],
    description:
      '5×/нед с отдыхом в среду: классика / сила / техника-памп / лёгкие тяги; advanced+. Для пикового блока с контролем усталости.',
  },
  {
    id: 'wl_rolling_2_1',
    name: 'ТА Rolling 2/1',
    mode: 'weightlifting',
    rotationDays: 3,
    sessionsPerRotation: 2,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'snatch_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'clean_day' },
      { kind: 'отдых', character: null },
    ],
    level: ['beginner', 'intermediate', 'advanced', 'enhanced'],
    description:
      'Rolling 2/1: 2 тяжёлых дня → 1 отдых → циклом (≈4.7 сессии/нед); микроцикл без привязки к календарной неделе, при высокой внезальной нагрузке.',
  },
  {
    id: 'sm_3_beginner',
    name: 'Стронг 3×/нед — новичок',
    mode: 'strongman',
    rotationDays: 7,
    sessionsPerRotation: 3,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'overhead_day' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'squat_day' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'event_day' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['beginner'],
    description:
      '3×/нед для новичка: жим/лог / присед / ивенты-техника (фермер/мешок/камни); без максимумов. Пулы по тегам, без спец-снарядов — фолбэк.',
  },
  {
    id: 'sm_4_static_split',
    name: 'Стронг 4×/нед — статика',
    mode: 'strongman',
    rotationDays: 7,
    sessionsPerRotation: 4,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'overhead_day' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'deadlift_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'squat_day' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'event_day' },
      { kind: 'отдых', character: null },
    ],
    level: ['intermediate', 'advanced'],
    description:
      '4×/нед статики: лог-жим / тяга-аксель / присед / статические ивенты; паузы отдыха между тяжёлыми днями. Уровень средний/продвинутый.',
  },
  {
    id: 'sm_5_moving_split',
    name: 'Стронг 5×/нед — moving',
    mode: 'strongman',
    rotationDays: 7,
    sessionsPerRotation: 5,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'deadlift_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'overhead_day' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'squat_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'event_day' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'event_day' },
      { kind: 'отдых', character: null },
    ],
    level: ['advanced', 'enhanced'],
    description:
      '5×/нед moving: тяга / жим / присед / два ивент-дня (переноски + загрузка); advanced+, спец-снаряды или фолбэк.',
  },
  {
    id: 'sm_rolling_3_2',
    name: 'Стронг Rolling 3/2',
    mode: 'strongman',
    rotationDays: 5,
    sessionsPerRotation: 3,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'overhead_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'deadlift_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'event_day' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['intermediate', 'advanced'],
    description:
      'Rolling 3/2: жим / тяга / ивенты → 2 отдыха → циклом (≈4.2 сессии/нед); восстановление между ивент-днями.',
  },
  {
    id: 'hyb_2_beginner',
    name: 'Гибрид 2×/нед — новичок',
    mode: 'hybrid',
    rotationDays: 7,
    sessionsPerRotation: 2,
    schedule: [
      { kind: 'тренировка', character: 'памп', sessionTag: 'oly_day' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'strength_day' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['beginner'],
    description:
      '2×/нед для входа в гибрид: олимпийка-техника / штанга-сила; без максимумов и ивентов, минимум при высокой внезальной нагрузке.',
  },
  {
    id: 'hyb_3_oly_events',
    name: 'Гибрид 3×/нед — классика+ивенты',
    mode: 'hybrid',
    rotationDays: 7,
    sessionsPerRotation: 3,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'snatch_day' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'clean_day' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'памп', sessionTag: 'event_day' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['intermediate', 'advanced'],
    description:
      '3×/нед: рывок / толчок / ивенты-памп; классика по пулам тегов, ивенты без спец-снарядов — фолбэк. Средний/продвинутый.',
  },
  {
    id: 'hyb_4_press_events',
    name: 'Гибрид 4×/нед — жим+ивенты',
    mode: 'hybrid',
    rotationDays: 7,
    sessionsPerRotation: 4,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'strength_day' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'overhead_day' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'oly_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'event_day' },
      { kind: 'отдых', character: null },
      { kind: 'отдых', character: null },
    ],
    level: ['intermediate', 'advanced'],
    description: '4×/нед: база-сила / лог-жим / олимпийка-техника / ивенты; жимовой и ивент-акцент при базе штанги.',
  },
  {
    id: 'hyb_5_hybrid_vol',
    name: 'Гибрид 5×/нед — объём',
    mode: 'hybrid',
    rotationDays: 7,
    sessionsPerRotation: 5,
    schedule: [
      { kind: 'тренировка', character: 'тяж', sessionTag: 'snatch_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'clean_day' },
      { kind: 'отдых', character: null },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'strength_day' },
      { kind: 'тренировка', character: 'тяж', sessionTag: 'overhead_day' },
      { kind: 'тренировка', character: 'памп', sessionTag: 'event_day' },
      { kind: 'отдых', character: null },
    ],
    level: ['advanced', 'enhanced'],
    description:
      '5×/нед: рывок / толчок / сила / лог+аксель / ивенты; advanced+, отдых в среду, только при хорошем восстановлении.',
  },
];

export function getStrengthSportPattern(id: string): StrengthSportPattern | undefined {
  return STRENGTH_SPORT_PATTERNS.find((p) => p.id === id);
}

export function patternsForMode(mode: StrengthSportMode): StrengthSportPattern[] {
  return STRENGTH_SPORT_PATTERNS.filter((p) => p.mode === mode || p.mode === 'any');
}

/**
 * Rolling-паттерн: цикл короче календарной недели, поэтому подпись «N×/нед» врёт —
 * 3 сессии за 4 дня дают 5.25 сессий/нед, а в некоторых неделях календарно 6.
 */
export const isRollingPattern = (p: StrengthSportPattern): boolean => p.rotationDays < 7;

/** Среднее число сессий в календарной неделе для паттерна (5.25 для rolling 3/1). */
export const weeklySessionEquivalent = (p: StrengthSportPattern): number =>
  Math.round(((p.sessionsPerRotation * 7) / p.rotationDays) * 100) / 100;

export function recommendStrengthSportPattern(
  mode: StrengthSportMode,
  daysPerWeek: number,
  level: string,
  goal?: string,
  equipment?: string[],
): StrengthSportPattern {
  const pool = patternsForMode(mode);
  // PRO: goal учитывается (technique нужен 4×, peaking 3×), equipment без specialty не рекомендует SM 3×
  let scored = pool.map((p) => {
    let score = 0;
    if (p.sessionsPerRotation === daysPerWeek) score += 10;
    else score -= Math.abs(p.sessionsPerRotation - daysPerWeek) * 2;
    if (p.level.includes(level)) score += 5;
    if (goal === 'technique' && p.sessionsPerRotation >= 4) score += 3;
    if (goal === 'peaking' && p.sessionsPerRotation <= 4) score += 2;
    const hasSpecialty = hasSpecialtyEquipment(equipment);
    if (!hasSpecialty && p.mode === 'strongman' && p.sessionsPerRotation >= 3) score -= 3;
    if (hasSpecialty && p.mode === 'strongman') score += 1;
    return { p, score };
  });
  scored.sort((a, b) => b.score - a.score);
  if (scored.length) return scored[0].p;
  let best = pool[0];
  let bestDiff = Math.abs(pool[0].sessionsPerRotation - daysPerWeek);
  for (const p of pool) {
    const d = Math.abs(p.sessionsPerRotation - daysPerWeek);
    if (d < bestDiff) {
      best = p;
      bestDiff = d;
    }
  }
  return best;
}

export function validateStrengthSportPatterns(): string[] {
  const errs: string[] = [];
  for (const p of STRENGTH_SPORT_PATTERNS) {
    if (p.schedule.length !== p.rotationDays)
      errs.push(`${p.id}: schedule.length ${p.schedule.length} !== rotationDays ${p.rotationDays}`);
    const training = p.schedule.filter((d) => d.kind === 'тренировка').length;
    if (training !== p.sessionsPerRotation)
      errs.push(`${p.id}: training ${training} !== sessionsPerRotation ${p.sessionsPerRotation}`);
  }
  return errs;
}
