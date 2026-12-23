/**
 * lms-selector.engine.ts — авто-подбор СРЦ-цикла по параметрам пользователя (Этап B4).
 * Scoring + rationale, по аналогии с split-selector. Обезличено.
 *
 * Критерии скоринга: направление(цель), уровень, период, мин.вес тела, доступные
 * тренировочные дни/нед, режим (натурал/курс/ПКТ). Возвращает ранжированный список.
 */
import { LMS_CYCLES, normalizeCycleDirection } from '../../data/lms-cycles/lms-cycle-index';
import type { SRCycleTemplate } from '../../data/lms-cycles/lms-types';
import { periodLabelRu, directionLabelRu } from '../../data/lms-cycles/period-labels';

/**
 * UserGoal — цель подбора цикла.
 * Ручной ПЛ и ПЛ-авто: 4 каноничные цели (Verkhoshansky/Bompa/Sheiko)
 *  - endurance = Выносливость (GPP, work capacity, ОФП) — 60-70% ×10-20, RIR 3-4
 *  - strength  = Сила (max strength, Прилепин 70-85% ×1-6)
 *  - speed     = Скорость/Координация (speed-strength, dynamic effort, техника)
 *               — 50-75% ×2-5 с акцентом на скорость штанги, паузы/цепи/дефициты
 *               — Zatsiorsky 2009: зона мощности, Siff/Verkhoshansky 2009 SPP speed
 *  - peak      = Выход на пик (peaking/taper, Bosquet 2007 ×0.4-0.65, синглы 90-105%)
 *  mass/mixed — легаси-синонимы (ББ-масса и смешанный); конвертируются в ПЛ-логику.
 */
export type UserGoal = 'strength' | 'mass' | 'endurance' | 'peak' | 'mixed' | 'speed';
export type UserLevel = 'novice' | 'II-KMS' | 'KMS-MS' | 'MS-MSMK' | 'II-MS' | 'KMS-MSMK' | 'intermediate';

export interface LMSSelectorInput {
  goal: UserGoal; // силовая / массонабор / выносливость / пик / смешанный
  level: UserLevel; // уровень спортсмена
  bodyWeight?: number; // кг
  daysPerWeek?: number; // доступных тренировочных дней
  direction?: 'powerlifting' | 'bench' | 'deadlift_bench' | 'armwrestling' | 'bodybuilding';
  mode?: 'natural' | 'on_course' | 'pct';
  sex?: 'male' | 'female';
  age?: number;
  gear?: 'raw' | 'equipped';
}

export interface LMSRankedCycle {
  cycle: SRCycleTemplate;
  score: number;
  rationale: string[];
  warnings: string[];
}

/** Mode-specific safety warning shared by ranking and consumers. */
export function modeMismatchWarning(input: LMSSelectorInput, cycle: SRCycleTemplate): string | null {
  const m = cycle.meta;
  if (input.mode === 'natural' && (m.level === 'KMS-MSMK' || m.level === 'MS-MSMK')) {
    return 'цикл рассчитан на продвинутого/enhanced-атлета и требует проверки объёма для натурала';
  }
  if (input.mode === 'natural' && m.period === 'peak') {
    return 'пиковый цикл не рекомендуется натуралу (восстановление ограничено)';
  }
  if (input.mode === 'pct' && m.period === 'peak') {
    return 'пиковый цикл противопоказан на ПКТ (риск перетренированности)';
  }
  if (input.mode === 'on_course' && m.period === 'endurance') {
    return 'выносливостный цикл не использует потенциал курса (низкая прогрессия)';
  }
  return null;
}

const GOAL_TO_PERIOD: Record<UserGoal, string[]> = {
  strength: ['strength', 'mixed'],
  mass: ['mass'],
  endurance: ['endurance'],
  peak: ['peak'],
  mixed: ['mixed', 'strength'],
  // speed/координация — отдельного периода 'speed' в БД нет; наследует strength/mixed
  // но допускается endurance как подготовительный скоростной блок (Verkhoshansky: preparatory speed block)
  speed: ['strength', 'mixed', 'endurance'],
};

/**
 * Канон уровней ПЛ (от слабого к сильному). Один список на селектор и сезон:
 * раньше он был скопирован в двух файлах, и «intermediate» стоял МЕЖДУ
 * KMS-MS и KMS-MSMK — цикл среднего уровня считался «сложнее» цикла KMS.
 */
export const PL_LEVEL_ORDER = ['novice', 'intermediate', 'II-KMS', 'II-MS', 'KMS-MS', 'KMS-MSMK', 'MS-MSMK'];

export function plLevelRank(lvl: string): number {
  const i = PL_LEVEL_ORDER.indexOf(String(lvl));
  // Неизвестный уровень — середина шкалы, а не «почти максимум».
  return i < 0 ? 1 : i;
}

export function rankCycles(input: LMSSelectorInput): LMSRankedCycle[] {
  const out: LMSRankedCycle[] = [];
  const userLevelRank = plLevelRank(input.level);
  const acceptablePeriods = GOAL_TO_PERIOD[input.goal] || [input.goal];

  for (const cycle of LMS_CYCLES) {
    let score = 0;
    const rationale: string[] = [];
    const warnings: string[] = [];
    const m = cycle.meta;

    // период/цель
    if (acceptablePeriods.includes(m.period)) {
      score += 40;
      rationale.push(`период «${periodLabelRu(m.period)}» соответствует цели «${input.goal}»`);
    } else {
      score -= 25;
      warnings.push(`период «${periodLabelRu(m.period)}» не идеален для цели «${input.goal}»`);
    }

    // направление
    const requestedDirection = input.direction ? normalizeCycleDirection(input.direction) : undefined;
    const cycleDirection = normalizeCycleDirection(m.direction);
    if (input.direction && m.direction === input.direction) {
      score += 25;
      rationale.push(`направление «${directionLabelRu(m.direction)}» совпадает`);
    } else if (input.direction && requestedDirection === cycleDirection) {
      score += 12;
      rationale.push(
        `направление «${directionLabelRu(m.direction)}» совместимо с «${directionLabelRu(input.direction)}»`,
      );
    } else if (input.direction) {
      score -= 15;
      warnings.push(
        `направление «${directionLabelRu(m.direction)}» отличается от запрошенного «${directionLabelRu(input.direction)}»`,
      );
    } else {
      score += 5;
    }

    // уровень (близость)
    const cycleLevelRank = plLevelRank(m.level);
    const levelDelta = Math.abs(cycleLevelRank - userLevelRank);
    if (levelDelta === 0) {
      score += 30;
      rationale.push(`уровень «${m.level}» точное совпадение`);
    } else if (levelDelta === 1) {
      score += 15;
      rationale.push(`уровень «${m.level}» близок`);
    } else if (levelDelta === 2) {
      score -= 5;
      warnings.push(`уровень «${m.level}» заметно отличается`);
    } else {
      score -= 20;
      warnings.push(`уровень «${m.level}» не подходит (Δ=${levelDelta})`);
    }

    // вес тела (с учётом пола: женские весовые категории ниже мужских)
    if (m.minBodyWeight != null && input.bodyWeight != null) {
      const adjMinBw = input.sex === 'female' ? Math.round(m.minBodyWeight * 0.78) : m.minBodyWeight;
      if (input.bodyWeight >= adjMinBw) {
        score += 10;
        rationale.push(`вес ${input.bodyWeight}кг ≥ минимума ${adjMinBw}кг`);
      } else {
        score -= 15;
        warnings.push(`вес ${input.bodyWeight}кг ниже минимума ${adjMinBw}кг`);
      }
    }

    // пол: приоритет женских специализированных циклов (cycle-pl-f-base-12)
    if (input.sex === 'female' && /pl-f-|female|жен/i.test(`${m.id} ${m.title}`)) {
      score += 18;
      rationale.push('специализированный цикл для женщин (выше объём/частота и ниже утомление ЦНС)');
    }

    // Masters (возраст ≥ 40): мягкая рекомендация циклов с умеренной частотой
    if (input.age != null && input.age >= 40) {
      if (m.sessionsPerWeek <= 3) {
        score += 6;
        rationale.push(`Masters (${input.age} лет): ≤3 дн/нед дают лучшее восстановление`);
      } else if (m.sessionsPerWeek >= 5) {
        warnings.push(`Masters (${input.age} лет): высокая частота (${m.sessionsPerWeek} дн/нед) — рассмотрите дополнительный делод`);
      }
    }

    // Экипировка (raw vs equipped): совет по перегрузочным вариантам
    if (input.gear === 'equipped') {
      rationale.push('Экипировка: добавьте перегрузочные вариации (бруски/слингшот/цепи) только по согласию');
    }

    // тренировочные дни
    if (input.daysPerWeek != null && m.sessionsPerWeek > 0) {
      if (m.sessionsPerWeek <= input.daysPerWeek) {
        score += 15;
        rationale.push(`нужно ${m.sessionsPerWeek} дн/нед, доступно ${input.daysPerWeek}`);
      } else {
        score -= 20;
        warnings.push(`нужно ${m.sessionsPerWeek} дн/нед, доступно только ${input.daysPerWeek}`);
      }
    }

    // режим: ПКТ — предпочитаем менее объёмные/интенсивные
    if (input.mode === 'pct' && (m.period === 'endurance' || m.period === 'strength')) {
      score += 5;
      rationale.push('подходит для ПКТ (умеренная прогрессия)');
    }
    // P2-9: mode mismatch penalty — natural user shouldn't get on_course cycle (too aggressive),
    // on_course user shouldn't get natural cycle (too conservative), PCT user shouldn't get
    // peak cycles (too intense for recovery). Previously no penalty → wrong cycles recommended.
    const modeWarning = modeMismatchWarning(input, cycle);
    if (modeWarning) {
      const penalty =
        input.mode === 'pct'
          ? 20
          : input.mode === 'natural' && (m.level === 'KMS-MSMK' || m.level === 'MS-MSMK')
            ? 10
            : input.mode === 'natural'
              ? 15
              : 10;
      score -= penalty;
      warnings.push(modeWarning);
    }

    out.push({ cycle, score, rationale, warnings });
  }
  return out.sort((a, b) => b.score - a.score);
}

/** Человекочитаемая сводка выбора. */
export function explainSelection(r: LMSRankedCycle): string {
  const m = r.cycle.meta;
  const lines = [
    `«${m.title}» — скоринг ${r.score}`,
    ...r.rationale.map((x) => '✓ ' + x),
    ...r.warnings.map((x) => '! ' + x),
  ];
  return lines.join('\n');
}
