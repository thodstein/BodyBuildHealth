/**
 * combat-cycle-library.ts — библиотека готовых циклов единоборств.
 * Именные авторские шаблоны (школа/система указана у каждого) поверх
 * ATR/Linear/Conjugate: цикл = дисциплина + цель + недели + дни + модель + сплит.
 * Применение — одной кнопкой в шаге «Сплит» (только параметры, движок 1-в-1).
 */
import { COMBAT_PATTERNS } from './combat-split-patterns';
import type { CombatInput } from './combat.types';

export interface CombatCycleTemplate {
  id: string;
  name: string;
  /** Авторская школа/система, по чьей опубликованной структуре собран цикл */
  author: string;
  discipline: CombatInput['discipline'];
  goal: CombatInput['goal'];
  level: CombatInput['level'];
  weeks: number;
  daysPerWeek: 2 | 3 | 4;
  periodizationModel: CombatInput['periodizationModel'];
  patternId: string;
  blurb: string;
}

export const COMBAT_CYCLE_LIBRARY: CombatCycleTemplate[] = [
  // ── Бокс: Boxing Science (кэмп 8–10 нед, 2–3 пика нагрузки, делоад, тапер;
  // Train Like a Champion: max strength 4–8 → strength-speed 3–5 → speed-strength 3–5;
  // любители: 3 фазы movement/strength/fitness) ──
  {
    id: 'cb-box-base-8', name: 'Бокс · база 8 нед', author: 'Boxing Science · база',
    discipline: 'boxing', goal: 'power', level: 'intermediate', weeks: 8, daysPerWeek: 3,
    periodizationModel: 'linear_12', patternId: 'combat_3',
    blurb: 'Верх/низ/фулбоди: шея, ротация, взрывные медболы. Линейный рост объёма.',
  },
  {
    id: 'cb-box-champion-10', name: 'Бокс · чемпионский кэмп 10 нед', author: 'Boxing Science · Train Like a Champion',
    discipline: 'boxing', goal: 'camp', level: 'advanced', weeks: 10, daysPerWeek: 3,
    periodizationModel: 'atr_10', patternId: 'combat_3',
    blurb: 'Макс. сила → скорость-силы → скорость + тапер к бою.',
  },
  {
    id: 'cb-box-amateur-6', name: 'Бокс · любительский сезон 6 нед', author: 'Boxing Science · Amateur',
    discipline: 'boxing', goal: 'endurance', level: 'beginner', weeks: 6, daysPerWeek: 2,
    periodizationModel: 'linear_12', patternId: 'combat_2a',
    blurb: 'Три кита любителей: движение, сила, фитнес. 2×/нед рядом с залом.',
  },
  // ── Борьба: межсезонье база → макс → мощность ──
  {
    id: 'cb-wrestle-base-6', name: 'Борьба · база 6 нед', author: 'Борцовская школа · база',
    discipline: 'wrestling', goal: 'power', level: 'intermediate', weeks: 6, daysPerWeek: 3,
    periodizationModel: 'atr_10', patternId: 'combat_3b',
    blurb: 'Тяги унилатерально, шея ×1.3, хват. ATR-укороченный: накопление → реализация.',
  },
  {
    id: 'cb-wrestle-peak-8', name: 'Борьба · пик 8 нед', author: 'Борцовская школа · пик',
    discipline: 'wrestling', goal: 'power', level: 'advanced', weeks: 8, daysPerWeek: 4,
    periodizationModel: 'atr_10', patternId: 'combat_4',
    blurb: 'Межсезонье: гипертрофия/ОФП → макс. сила → мощность. 4×/нед.',
  },
  // ── ММА: linear off-season, block camp, contrast (EliteFTS), Bible-taper ──
  {
    id: 'cb-mma-offseason-12', name: 'ММА · межсезонье 12 нед', author: 'MMA linear · межсезонье',
    discipline: 'mma', goal: 'power', level: 'intermediate', weeks: 12, daysPerWeek: 3,
    periodizationModel: 'linear_12', patternId: 'combat_3',
    blurb: 'Линейно: гипертрофия/ОФП 4 → макс. сила 4 → мощность 4. Слабые места растут здесь.',
  },
  {
    id: 'cb-mma-camp-8', name: 'ММА · кэмп к бою 8 нед', author: 'MMA block · файт-кэмп',
    discipline: 'mma', goal: 'camp', level: 'advanced', weeks: 8, daysPerWeek: 4,
    periodizationModel: 'atr_10', patternId: 'combat_4',
    blurb: 'Блочно: сила 3–4 → мощность 2–3 → кондиция + тапер 8–14 дней.',
  },
  {
    id: 'cb-mma-contrast-8', name: 'ММА · контрастный силовой 8 нед', author: 'EliteFTS · Matt Mills',
    discipline: 'mma', goal: 'power', level: 'advanced', weeks: 8, daysPerWeek: 3,
    periodizationModel: 'conjugate', patternId: 'combat_3',
    blurb: 'Тяж + плио парами: присед/прыжок, жим/медбол, тяга/сплит-присед.',
  },
  {
    id: 'cb-mma-cut-4', name: 'ММА · весогонка + пик 4 нед', author: 'ISSN · весогонка',
    discipline: 'mma', goal: 'weight_cut', level: 'intermediate', weeks: 4, daysPerWeek: 3,
    periodizationModel: 'conjugate', patternId: 'combat_3b',
    blurb: 'Сопряжённая волна под дефицит: объём ×0.75, RIR 3-4, без отказа.',
  },
  // ── Кикбоксинг: пирамиды HIIT, muscle buffering, fight-HIIT + тапер ──
  {
    id: 'cb-kick-cond-6', name: 'Кикбоксинг · кондиция 6 нед', author: 'Boxing Science · кондиция',
    discipline: 'kickboxing', goal: 'endurance', level: 'intermediate', weeks: 6, daysPerWeek: 3,
    periodizationModel: 'linear_12', patternId: 'combat_3',
    blurb: 'Ноги + ротация кора, силовая выносливость 8-15, короткие отдыхи.',
  },
  {
    id: 'cb-kick-fight-10', name: 'Кикбоксинг · к бою 10 нед', author: 'Boxing Science · fight HIIT',
    discipline: 'kickboxing', goal: 'camp', level: 'advanced', weeks: 10, daysPerWeek: 3,
    periodizationModel: 'atr_10', patternId: 'combat_3b',
    blurb: 'Пирамиды HIIT → muscle buffering → fight-раунды + тапер. Ноги в приоритете.',
  },
  // ── Общая: ОФП и линейная сила ──
  {
    id: 'cb-general-ofp-6', name: 'Общая ОФП 6 нед', author: 'ОФП · поддержка',
    discipline: 'general', goal: 'maintenance', level: 'beginner', weeks: 6, daysPerWeek: 2,
    periodizationModel: 'linear_12', patternId: 'combat_2a',
    blurb: 'Минимум 2×/нед на фоне высокой внезальной: RIR 3-4, поддержка.',
  },
  {
    id: 'cb-general-strength-8', name: 'Общая · сила 8 нед', author: 'Линейная волна · сила',
    discipline: 'general', goal: 'power', level: 'intermediate', weeks: 8, daysPerWeek: 3,
    periodizationModel: 'linear_12', patternId: 'combat_3',
    blurb: 'Линейная волна 5→4→3 на базе, двойная прогрессия в подсобке.',
  },
  // ── PRO-волна: весогонка по дисциплинам, кэмпы, enhanced, отель, женская/teen-база,
  //    поддержание в сезоне (ISSN 2025 · Boxing Science · борцовские школы) ──
  {
    id: 'cb-box-cut-6', name: 'Бокс · весогонка 6 нед', author: 'ISSN · весогонка',
    discipline: 'boxing', goal: 'weight_cut', level: 'intermediate', weeks: 6, daysPerWeek: 3,
    periodizationModel: 'linear_12', patternId: 'combat_3',
    blurb: 'Дефицит + объём ×0.75, RIR 3-4 без отказа; сохранение силы удара (Boxing Science).',
  },
  {
    id: 'cb-wrestle-cut-6', name: 'Борьба · весогонка 6 нед', author: 'ISSN · весогонка',
    discipline: 'wrestling', goal: 'weight_cut', level: 'intermediate', weeks: 6, daysPerWeek: 3,
    periodizationModel: 'linear_12', patternId: 'combat_3b',
    blurb: 'Сгон к взвешиванию: тяги/шея сохраняются, объём ↓, без отказа.',
  },
  {
    id: 'cb-kick-cut-6', name: 'Кикбоксинг · весогонка 6 нед', author: 'ISSN · весогонка',
    discipline: 'kickboxing', goal: 'weight_cut', level: 'intermediate', weeks: 6, daysPerWeek: 3,
    periodizationModel: 'linear_12', patternId: 'combat_3',
    blurb: 'Дефицит с приоритетом ног/ротации; техника под усталостью.',
  },
  {
    id: 'cb-wrestle-camp-8', name: 'Борьба · кэмп 8 нед', author: 'Борцовская школа · кэмп',
    discipline: 'wrestling', goal: 'camp', level: 'advanced', weeks: 8, daysPerWeek: 4,
    periodizationModel: 'atr_10', patternId: 'combat_4',
    blurb: 'Межсезонье→пик: сила→мощность→кэмп + тапер 8-14 дней.',
  },
  {
    id: 'cb-general-camp-8', name: 'Общая · кэмп 8 нед', author: 'ОФП · кэмп',
    discipline: 'general', goal: 'camp', level: 'intermediate', weeks: 8, daysPerWeek: 3,
    periodizationModel: 'camp_8', patternId: 'combat_3',
    blurb: 'Поддержание силы в кэмпе: 3×/нед, RIR 2-3, тапер к дате боя.',
  },
  {
    id: 'cb-mma-enhanced-8', name: 'ММА · PRO 8 нед (курс)', author: 'MMA block · enhanced',
    discipline: 'mma', goal: 'power', level: 'enhanced', weeks: 8, daysPerWeek: 4,
    periodizationModel: 'atr_10', patternId: 'combat_4',
    blurb: 'Расширенный объём (PED-надбавка) + блочная сила/мощность; 4×/нед.',
  },
  {
    id: 'cb-box-enhanced-8', name: 'Бокс · PRO кэмп 8 нед (курс)', author: 'Boxing Science · enhanced',
    discipline: 'boxing', goal: 'camp', level: 'enhanced', weeks: 8, daysPerWeek: 4,
    periodizationModel: 'atr_10', patternId: 'combat_4',
    blurb: 'Кэмп с расширенным объёмом: сила→скорость→тапер; восстановление на курсе.',
  },
  {
    id: 'cb-mma-hotel-4', name: 'ММА · отель 4 нед (свой вес)', author: 'ОФП · поездка',
    discipline: 'mma', goal: 'maintenance', level: 'intermediate', weeks: 4, daysPerWeek: 2,
    periodizationModel: 'linear_12', patternId: 'combat_2a',
    blurb: 'Поездка/отель: только свой вес, объём ×0.9 — поддержание силы.',
  },
  {
    id: 'cb-general-f-base-6', name: 'Общая · женская база 6 нед', author: 'ОФП · женская база',
    discipline: 'general', goal: 'maintenance', level: 'beginner', weeks: 6, daysPerWeek: 2,
    periodizationModel: 'linear_12', patternId: 'combat_2a',
    blurb: 'Женская база: 2×/нед, унилатеральная работа, шея/хват мягче, RIR 3-4.',
  },
  {
    id: 'cb-teen-4', name: 'Общая · подросток 4 нед', author: 'ОФП · teen-гейт',
    discipline: 'general', goal: 'maintenance', level: 'beginner', weeks: 4, daysPerWeek: 2,
    periodizationModel: 'linear_12', patternId: 'combat_2a',
    blurb: '14–15 лет: техника и изометрия шеи (teen-гейт), без hard spar и манипуляций.',
  },
  {
    id: 'cb-box-maint-4', name: 'Бокс · поддержание в сезоне 4 нед', author: 'Boxing Science · in-season',
    discipline: 'boxing', goal: 'maintenance', level: 'intermediate', weeks: 4, daysPerWeek: 2,
    periodizationModel: 'linear_12', patternId: 'combat_2a',
    blurb: 'Между боями: 2×/нед, RIR 3-4, шея/кор — сохранение без усталости.',
  },
  {
    id: 'cb-wrestle-maint-4', name: 'Борьба · поддержание 4 нед', author: 'Борцовская школа · in-season',
    discipline: 'wrestling', goal: 'maintenance', level: 'intermediate', weeks: 4, daysPerWeek: 2,
    periodizationModel: 'linear_12', patternId: 'combat_2a',
    blurb: 'Турнирный сезон: тяги/шея/хват в поддержании, RIR 3-4.',
  },
  // ── P0-3 (25.12): расширение библиотеки 25 → 40. Ниже — планировочные пресеты
  //    (автор «Пресет планировщика · …», не чужие школы): комбинации дисциплины/
  //    цели/уровня/длины/модели на существующих сплитах и правилах движка. ──
  {
    id: 'cb-preset-box-endure-6', name: 'Бокс · выносливость 6 нед', author: 'Пресет планировщика · выносливость',
    discipline: 'boxing', goal: 'endurance', level: 'intermediate', weeks: 6, daysPerWeek: 3,
    periodizationModel: 'linear_12', patternId: 'combat_3',
    blurb: 'Силовая выносливость + кондиция, объём умеренный, RIR 3-4; 3×/нед.',
  },
  {
    id: 'cb-preset-box-beginner-8', name: 'Бокс · новичок 8 нед', author: 'Пресет планировщика · старт',
    discipline: 'boxing', goal: 'power', level: 'beginner', weeks: 8, daysPerWeek: 2,
    periodizationModel: 'linear_12', patternId: 'combat_2a',
    blurb: 'Вход в силовую: 2×/нед, техника, умеренные RIR; шея/кор без перегруза.',
  },
  {
    id: 'cb-preset-kick-camp-8', name: 'Кикбоксинг · кэмп 8 нед', author: 'Пресет планировщика · кэмп',
    discipline: 'kickboxing', goal: 'camp', level: 'intermediate', weeks: 8, daysPerWeek: 3,
    periodizationModel: 'camp_8', patternId: 'combat_3',
    blurb: 'Кэмп к бою: ноги/ротация + кондиция, подводка к дате; 3×/нед.',
  },
  {
    id: 'cb-preset-kick-beginner-6', name: 'Кикбоксинг · новичок 6 нед', author: 'Пресет планировщика · старт',
    discipline: 'kickboxing', goal: 'power', level: 'beginner', weeks: 6, daysPerWeek: 2,
    periodizationModel: 'linear_12', patternId: 'combat_2a',
    blurb: 'Базовые паттерны и техника, 2×/нед; без тяжёлого плио.',
  },
  {
    id: 'cb-preset-kick-maint-4', name: 'Кикбоксинг · поддержание 4 нед', author: 'Пресет планировщика · in-season',
    discipline: 'kickboxing', goal: 'maintenance', level: 'intermediate', weeks: 4, daysPerWeek: 2,
    periodizationModel: 'linear_12', patternId: 'combat_2b',
    blurb: 'Между стартами: 2×/нед фулбоди, RIR 3-4, сохранение силы ног/кора.',
  },
  {
    id: 'cb-preset-wrestle-endure-8', name: 'Борьба · выносливость 8 нед', author: 'Пресет планировщика · выносливость',
    discipline: 'wrestling', goal: 'endurance', level: 'intermediate', weeks: 8, daysPerWeek: 3,
    periodizationModel: 'linear_12', patternId: 'combat_3b',
    blurb: 'Хват/шея/спина в силовой выносливости 10-20, короткие отдыхи; 3×/нед.',
  },
  {
    id: 'cb-preset-wrestle-beginner-6', name: 'Борьба · новичок 6 нед', author: 'Пресет планировщика · старт',
    discipline: 'wrestling', goal: 'power', level: 'beginner', weeks: 6, daysPerWeek: 2,
    periodizationModel: 'linear_12', patternId: 'combat_2a',
    blurb: 'База тяг/приседов и шеи, 2×/нед, техника прежде веса.',
  },
  {
    id: 'cb-preset-mma-endure-8', name: 'ММА · выносливость 8 нед', author: 'Пресет планировщика · выносливость',
    discipline: 'mma', goal: 'endurance', level: 'intermediate', weeks: 8, daysPerWeek: 3,
    periodizationModel: 'atr_10', patternId: 'combat_3',
    blurb: 'ATR с акцентом на силовую выносливость и кондицию; 3×/нед.',
  },
  {
    id: 'cb-preset-mma-beginner-6', name: 'ММА · новичок 6 нед', author: 'Пресет планировщика · старт',
    discipline: 'mma', goal: 'power', level: 'beginner', weeks: 6, daysPerWeek: 2,
    periodizationModel: 'linear_12', patternId: 'combat_2b',
    blurb: 'Фулбоди-база 2×/нед: техника, кор, шея; без форсированного объёма.',
  },
  {
    id: 'cb-preset-mma-conjugate-6', name: 'ММА · сопряжённый 6 нед', author: 'Пресет планировщика · conjugate',
    discipline: 'mma', goal: 'power', level: 'advanced', weeks: 6, daysPerWeek: 3,
    periodizationModel: 'conjugate', patternId: 'combat_3',
    blurb: 'Сопряжённая волна: тяж/динамика/объём в неделе; 3×/нед.',
  },
  {
    id: 'cb-preset-general-endure-6', name: 'Общая · выносливость 6 нед', author: 'Пресет планировщика · выносливость',
    discipline: 'general', goal: 'endurance', level: 'beginner', weeks: 6, daysPerWeek: 2,
    periodizationModel: 'linear_12', patternId: 'combat_2a',
    blurb: 'Общая силовая выносливость и аэробная база, 2×/нед.',
  },
  {
    id: 'cb-preset-general-maint-4', name: 'Общая · поддержание 4 нед', author: 'Пресет планировщика · in-season',
    discipline: 'general', goal: 'maintenance', level: 'intermediate', weeks: 4, daysPerWeek: 2,
    periodizationModel: 'linear_12', patternId: 'combat_2b',
    blurb: 'Компактное фулбоди 2×/нед для занятых недель; RIR 3-4.',
  },
  {
    id: 'cb-preset-box-cut-4', name: 'Бокс · экспресс-весогонка 4 нед', author: 'Пресет планировщика · весогонка',
    discipline: 'boxing', goal: 'weight_cut', level: 'intermediate', weeks: 4, daysPerWeek: 3,
    periodizationModel: 'linear_12', patternId: 'combat_3',
    blurb: 'Короткий дефицитный блок: объём ×0.75, RIR 3-4, без отказа; вес вводится отдельно.',
  },
  {
    id: 'cb-preset-kick-power-4', name: 'Кикбоксинг · мощность 4 нед', author: 'Пресет планировщика · мощность',
    discipline: 'kickboxing', goal: 'power', level: 'advanced', weeks: 4, daysPerWeek: 3,
    periodizationModel: 'conjugate', patternId: 'combat_3',
    blurb: 'Короткий блок мощности: тяж + плио/медбол, RIR 1-2; 3×/нед.',
  },
  {
    id: 'cb-preset-wrestle-power-4', name: 'Борьба · мощность 4 нед', author: 'Пресет планировщика · мощность',
    discipline: 'wrestling', goal: 'power', level: 'advanced', weeks: 4, daysPerWeek: 4,
    periodizationModel: 'atr_10', patternId: 'combat_4',
    blurb: 'Пиковый 4-недельный блок: тяги/шея/хват + мощность, 4×/нед.',
  },
  // ── P2-6 (26.12): расширение библиотеки 40 → 60. Ещё 20 планировочных пресетов
  //    (автор «Пресет планировщика · …») на тех же сплитах и правилах движка. ──
  {
    id: 'cb-preset2-box-endure-10', name: 'Бокс · выносливость 10 нед', author: 'Пресет планировщика · выносливость',
    discipline: 'boxing', goal: 'endurance', level: 'intermediate', weeks: 10, daysPerWeek: 3,
    periodizationModel: 'atr_10', patternId: 'combat_3',
    blurb: 'ATR-волна с акцентом на силовую выносливость, связки и кондицию; RIR 3-4, 3×/нед.',
  },
  {
    id: 'cb-preset2-box-maint-6', name: 'Бокс · поддержание 6 нед', author: 'Пресет планировщика · in-season',
    discipline: 'boxing', goal: 'maintenance', level: 'intermediate', weeks: 6, daysPerWeek: 2,
    periodizationModel: 'linear_12', patternId: 'combat_2b',
    blurb: 'Между стартами: 2×/нед фулбоди, шея/кор/хват в поддержании, RIR 3-4.',
  },
  {
    id: 'cb-preset2-box-camp-8', name: 'Бокс · кэмп 8 нед', author: 'Пресет планировщика · кэмп',
    discipline: 'boxing', goal: 'camp', level: 'intermediate', weeks: 8, daysPerWeek: 3,
    periodizationModel: 'camp_8', patternId: 'combat_3',
    blurb: 'Кэмп-волна 3×/нед: сила → скорость → подводка к дате боя; без форсированного объёма.',
  },
  {
    id: 'cb-preset2-box-power-6', name: 'Бокс · мощность 6 нед', author: 'Пресет планировщика · мощность',
    discipline: 'boxing', goal: 'power', level: 'advanced', weeks: 6, daysPerWeek: 4,
    periodizationModel: 'conjugate', patternId: 'combat_4',
    blurb: 'Сопряжённый блок 4×/нед: тяжёлые жим/тяга + плио-пары, RIR 1-2; 4 дня — при внезальной ≤3×/нед.',
  },
  {
    id: 'cb-preset2-wrestle-endure-6', name: 'Борьба · выносливость 6 нед (старт)', author: 'Пресет планировщика · выносливость',
    discipline: 'wrestling', goal: 'endurance', level: 'beginner', weeks: 6, daysPerWeek: 2,
    periodizationModel: 'linear_12', patternId: 'combat_2a',
    blurb: 'Старт в силовую выносливость: база тяг и кора, хват и шея постепенно; 2×/нед.',
  },
  {
    id: 'cb-preset2-wrestle-maint-6', name: 'Борьба · поддержание 6 нед', author: 'Пресет планировщика · in-season',
    discipline: 'wrestling', goal: 'maintenance', level: 'intermediate', weeks: 6, daysPerWeek: 2,
    periodizationModel: 'linear_12', patternId: 'combat_2b',
    blurb: 'В турнирном сезоне: 2×/нед фулбоди, тяги/шея/хват без накопления усталости, RIR 3-4.',
  },
  {
    id: 'cb-preset2-wrestle-cut-4', name: 'Борьба · экспресс-весогонка 4 нед', author: 'Пресет планировщика · весогонка',
    discipline: 'wrestling', goal: 'weight_cut', level: 'intermediate', weeks: 4, daysPerWeek: 3,
    periodizationModel: 'linear_12', patternId: 'combat_3b',
    blurb: 'Короткий дефицитный блок: тяги и шея сохраняются, объём ×0.75, RIR 3-4, без отказа.',
  },
  {
    id: 'cb-preset2-wrestle-camp-8', name: 'Борьба · кэмп 8 нед (3×/нед)', author: 'Пресет планировщика · кэмп',
    discipline: 'wrestling', goal: 'camp', level: 'intermediate', weeks: 8, daysPerWeek: 3,
    periodizationModel: 'camp_8', patternId: 'combat_3b',
    blurb: 'Кэмп-волна 3×/нед: тяги/хват/шея + мощность, подводка к дате боя.',
  },
  {
    id: 'cb-preset2-mma-endure-6', name: 'ММА · выносливость 6 нед (старт)', author: 'Пресет планировщика · выносливость',
    discipline: 'mma', goal: 'endurance', level: 'beginner', weeks: 6, daysPerWeek: 2,
    periodizationModel: 'linear_12', patternId: 'combat_2a',
    blurb: 'Вход в силовую выносливость 2×/нед: база верха/низа, кор и шея без перегруза.',
  },
  {
    id: 'cb-preset2-mma-maint-6', name: 'ММА · поддержание 6 нед', author: 'Пресет планировщика · in-season',
    discipline: 'mma', goal: 'maintenance', level: 'intermediate', weeks: 6, daysPerWeek: 3,
    periodizationModel: 'linear_12', patternId: 'combat_3',
    blurb: 'Между боями и сборами: 3×/нед, сила в поддержании, RIR 3-4, без тяжёлого плио.',
  },
  {
    id: 'cb-preset2-mma-cut-6', name: 'ММА · весогонка 6 нед', author: 'Пресет планировщика · весогонка',
    discipline: 'mma', goal: 'weight_cut', level: 'intermediate', weeks: 6, daysPerWeek: 3,
    periodizationModel: 'linear_12', patternId: 'combat_3b',
    blurb: 'Дефицит с сохранением силы: объём ×0.75, RIR 3-4; вес вводится отдельно.',
  },
  {
    id: 'cb-preset2-mma-camp-10', name: 'ММА · кэмп 10 нед', author: 'Пресет планировщика · кэмп',
    discipline: 'mma', goal: 'camp', level: 'advanced', weeks: 10, daysPerWeek: 4,
    periodizationModel: 'atr_10', patternId: 'combat_4',
    blurb: 'Длинный кэмп 4×/нед: база → сила/мощность → тапер; 4 дня — при внезальной ≤3×/нед.',
  },
  {
    id: 'cb-preset2-kick-endure-8', name: 'Кикбоксинг · выносливость 8 нед', author: 'Пресет планировщика · выносливость',
    discipline: 'kickboxing', goal: 'endurance', level: 'intermediate', weeks: 8, daysPerWeek: 3,
    periodizationModel: 'linear_12', patternId: 'combat_3',
    blurb: 'Ноги и кор в силовой выносливости: короткие отдыхи, техника под лёгкой усталостью.',
  },
  {
    id: 'cb-preset2-kick-beginner-8', name: 'Кикбоксинг · новичок 8 нед', author: 'Пресет планировщика · старт',
    discipline: 'kickboxing', goal: 'power', level: 'beginner', weeks: 8, daysPerWeek: 2,
    periodizationModel: 'linear_12', patternId: 'combat_2a',
    blurb: 'База 2×/нед: паттерны и техника прежде веса; плио — после освоения приземления.',
  },
  {
    id: 'cb-preset2-kick-cut-4', name: 'Кикбоксинг · экспресс-весогонка 4 нед', author: 'Пресет планировщика · весогонка',
    discipline: 'kickboxing', goal: 'weight_cut', level: 'intermediate', weeks: 4, daysPerWeek: 3,
    periodizationModel: 'linear_12', patternId: 'combat_3',
    blurb: 'Короткий дефицит: ноги/ротация в объёме ×0.75, RIR 3-4, без отказа.',
  },
  {
    id: 'cb-preset2-kick-maint-6', name: 'Кикбоксинг · поддержание 6 нед', author: 'Пресет планировщика · in-season',
    discipline: 'kickboxing', goal: 'maintenance', level: 'advanced', weeks: 6, daysPerWeek: 2,
    periodizationModel: 'linear_12', patternId: 'combat_2b',
    blurb: 'Между стартами: 2×/нед фулбоди, ноги/кор/шея в поддержании, RIR 3-4.',
  },
  {
    id: 'cb-preset2-general-strength-10', name: 'Общая · сила 10 нед', author: 'Пресет планировщика · сила',
    discipline: 'general', goal: 'power', level: 'intermediate', weeks: 10, daysPerWeek: 3,
    periodizationModel: 'atr_10', patternId: 'combat_3',
    blurb: 'ATR 10 нед: база → сила → мощность, 3×/нед; поддержка при высокой внезальной.',
  },
  {
    id: 'cb-preset2-general-endure-8', name: 'Общая · выносливость 8 нед', author: 'Пресет планировщика · выносливость',
    discipline: 'general', goal: 'endurance', level: 'intermediate', weeks: 8, daysPerWeek: 2,
    periodizationModel: 'linear_12', patternId: 'combat_2b',
    blurb: 'Общая силовая выносливость 2×/нед: фулбоди-связки и кондиция без ударной нагрузки.',
  },
  {
    id: 'cb-preset2-general-cut-6', name: 'Общая · весогонка 6 нед', author: 'Пресет планировщика · весогонка',
    discipline: 'general', goal: 'weight_cut', level: 'intermediate', weeks: 6, daysPerWeek: 3,
    periodizationModel: 'linear_12', patternId: 'combat_3',
    blurb: 'Дефицитный блок: объём ×0.75, RIR 3-4, без отказа; вес и калории — отдельно.',
  },
  {
    id: 'cb-preset2-general-enhanced-8', name: 'Общая · PRO-база 8 нед (курс)', author: 'Пресет планировщика · PRO',
    discipline: 'general', goal: 'power', level: 'enhanced', weeks: 8, daysPerWeek: 4,
    periodizationModel: 'atr_10', patternId: 'combat_4',
    blurb: 'Расширенный объём (PED-надбавка) 4×/нед: блочная сила/мощность; восстановление на курсе.',
  },
];

export function getCombatCycle(id: string): CombatCycleTemplate | null {
  return COMBAT_CYCLE_LIBRARY.find(c => c.id === id) || null;
}

/** Проверка библиотеки: все patternId существуют, дни совпадают со сплитом. */
export function validateCombatCycles(): string[] {
  const errs: string[] = [];
  const levels = ['beginner', 'intermediate', 'advanced', 'enhanced'];
  for (const c of COMBAT_CYCLE_LIBRARY) {
    const p = COMBAT_PATTERNS.find(p => p.id === c.patternId);
    if (!p) { errs.push(`${c.id}: нет паттерна ${c.patternId}`); continue; }
    if (p.sessionsPerRotation !== c.daysPerWeek) errs.push(`${c.id}: дни ${c.daysPerWeek} !== сплит ${p.sessionsPerRotation}`);
    if (c.weeks < 2 || c.weeks > 12) errs.push(`${c.id}: недели вне 2-12`);
    if (!c.author) errs.push(`${c.id}: нет автора`);
    if (!levels.includes(c.level as string)) errs.push(`${c.id}: уровень ${c.level}`);
  }
  return errs;
}
