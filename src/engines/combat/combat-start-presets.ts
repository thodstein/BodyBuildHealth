/**
 * combat-start-presets.ts — быстрые стартовые пресеты главной планировщика
 * единоборств. Пресет — осознанная стартовая точка (не диагноз и не мед.
 * рекомендация): задаёт дисциплину/цель/уровень/длину/частоту и пару
 * планировочных опций, после чего движок собирает план по общим правилам.
 */
import type { CombatInput } from './combat.types';
import { styleVariantsForDiscipline } from './combat-discipline-variants';

export interface CombatStartPreset {
  id: string;
  emoji: string;
  title: string;
  subtitle: string;
  /** Что пресет предполагает — показываем честно в подсказке. */
  assumes: string;
  input: Partial<CombatInput>;
}

export const COMBAT_START_PRESETS: CombatStartPreset[] = [
  {
    id: 'boxing-base-8',
    emoji: '🥊',
    title: 'Бокс · база 8 нед',
    subtitle: 'Взрывная сила + кондиция, 3 дня',
    assumes: 'Средний уровень, полный зал, ATR 5/3/2, стиль ударника',
    input: {
      discipline: 'boxing',
      goal: 'power',
      level: 'intermediate',
      weeks: 8,
      daysPerWeek: 3,
      periodizationModel: 'atr_10',
      conditioningMode: 'auto',
      fightStyle: 'striker',
    },
  },
  {
    id: 'mma-camp-8',
    emoji: '🥋',
    title: 'ММА · кэмп 8 нед',
    subtitle: 'Лагерь к бою, 4 дня',
    assumes: 'Продвинутый уровень, полный зал, кэмп-раскладка 8 недель',
    input: {
      discipline: 'mma',
      goal: 'camp',
      level: 'advanced',
      weeks: 8,
      daysPerWeek: 4,
      periodizationModel: 'camp_8',
      conditioningMode: 'auto',
      fightStyle: 'hybrid',
    },
  },
  {
    id: 'wrestling-strength-8',
    emoji: '🤼',
    title: 'Борьба · сила 8 нед',
    subtitle: 'Максимальная сила + хват, 4 дня',
    assumes: 'Продвинутый уровень, полный зал, ATR, стиль борца',
    input: {
      discipline: 'wrestling',
      goal: 'power',
      level: 'advanced',
      weeks: 8,
      daysPerWeek: 4,
      periodizationModel: 'atr_10',
      conditioningMode: 'auto',
      fightStyle: 'grappler',
    },
  },
  {
    id: 'kickboxing-power-6',
    emoji: '🦵',
    title: 'Кикбоксинг · мощность 6 нед',
    subtitle: 'Full contact, 3 дня',
    assumes: 'Средний уровень, полный зал, акцент ноги/ротация',
    input: {
      discipline: 'kickboxing',
      goal: 'power',
      level: 'intermediate',
      weeks: 6,
      daysPerWeek: 3,
      periodizationModel: 'atr_10',
      conditioningMode: 'auto',
      fightStyle: 'striker',
      styleVariant: 'kickboxing_full',
    },
  },
  {
    id: 'endurance-6',
    emoji: '🔥',
    title: 'Единоборства · выносливость 6 нед',
    subtitle: 'Объём + кондиция, 3 дня',
    assumes: 'Средний уровень, полный зал, авто-кондиция',
    input: {
      discipline: 'mma',
      goal: 'endurance',
      level: 'intermediate',
      weeks: 6,
      daysPerWeek: 3,
      periodizationModel: 'atr_10',
      conditioningMode: 'auto',
      fightStyle: 'hybrid',
    },
  },
  {
    id: 'min-time-4',
    emoji: '⏱️',
    title: 'Минимум времени · 4 нед',
    subtitle: '2 дня, сессия ≤45 мин',
    assumes: 'Поддержание, лимит сессии 45 минут, полный зал',
    input: {
      discipline: 'mma',
      goal: 'maintenance',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 2,
      periodizationModel: 'atr_10',
      conditioningMode: 'auto',
      maxSessionMinutes: 45,
    },
  },
  {
    id: 'travel-4',
    emoji: '✈️',
    title: 'В поездке · 4 нед',
    subtitle: 'Отель/свой вес, 2 дня',
    assumes: 'Поддержание, пул «свой вес/резинки», объём ×0.9',
    input: {
      discipline: 'general',
      goal: 'maintenance',
      level: 'intermediate',
      weeks: 4,
      daysPerWeek: 2,
      periodizationModel: 'atr_10',
      conditioningMode: 'auto',
      travelMode: 'hotel',
    },
  },
  {
    id: 'beginner-6',
    emoji: '🌱',
    title: 'Новичок · техника 6 нед',
    subtitle: '2 дня, аэробная база',
    assumes: 'Новичок, 2 дня в неделю, умеренный RIR 3-4',
    input: {
      discipline: 'boxing',
      goal: 'power',
      level: 'beginner',
      weeks: 6,
      daysPerWeek: 2,
      periodizationModel: 'atr_10',
      conditioningMode: 'aerobic',
      fightStyle: 'striker',
    },
  },
];

const DISCIPLINES = ['boxing', 'mma', 'wrestling', 'kickboxing', 'general'] as const;
const GOALS = ['power', 'endurance', 'maintenance', 'camp', 'weight_cut'] as const;
const LEVELS = ['beginner', 'intermediate', 'advanced', 'enhanced'] as const;
const MODELS = ['atr_10', 'linear_12', 'conjugate', 'camp_8', 'linear'] as const;
const COND = ['auto', 'off', 'alactic', 'lactic', 'aerobic'] as const;
const STYLES = ['striker', 'grappler', 'hybrid'] as const;

/** Проверка пресетов: поля в допустимых множествах, уникальные id, нет мусора. */
export function validateCombatStartPresets(): string[] {
  const errs: string[] = [];
  const seen = new Set<string>();
  const bad = /undefined|NaN|\[object Object\]/;
  for (const p of COMBAT_START_PRESETS) {
    if (seen.has(p.id)) errs.push(`${p.id}: дубль id`);
    seen.add(p.id);
    for (const f of ['id', 'emoji', 'title', 'subtitle', 'assumes'] as const) {
      const v = String(p[f] || '').trim();
      if (!v) errs.push(`${p.id}: пустое ${f}`);
      if (bad.test(v)) errs.push(`${p.id}: мусор в ${f}`);
    }
    const inp = p.input || {};
    if (!(DISCIPLINES as readonly string[]).includes(String(inp.discipline))) errs.push(`${p.id}: дисциплина`);
    if (!(GOALS as readonly string[]).includes(String(inp.goal))) errs.push(`${p.id}: цель`);
    if (!(LEVELS as readonly string[]).includes(String(inp.level))) errs.push(`${p.id}: уровень`);
    if (!Number.isInteger(inp.weeks) || (inp.weeks as number) < 2 || (inp.weeks as number) > 12)
      errs.push(`${p.id}: недели вне 2..12`);
    if (!Number.isInteger(inp.daysPerWeek) || (inp.daysPerWeek as number) < 2 || (inp.daysPerWeek as number) > 4)
      errs.push(`${p.id}: дни вне 2..4`);
    if (inp.periodizationModel && !(MODELS as readonly string[]).includes(inp.periodizationModel))
      errs.push(`${p.id}: модель`);
    if (inp.conditioningMode && !(COND as readonly string[]).includes(inp.conditioningMode))
      errs.push(`${p.id}: кондиция`);
    if (inp.fightStyle && !(STYLES as readonly string[]).includes(inp.fightStyle)) errs.push(`${p.id}: стиль боя`);
    if (inp.styleVariant) {
      const allowed = styleVariantsForDiscipline(inp.discipline as any).some((v) => v.id === inp.styleVariant);
      if (!allowed) errs.push(`${p.id}: styleVariant не подходит дисциплине`);
    }
    if (inp.maxSessionMinutes != null && (!Number.isFinite(inp.maxSessionMinutes) || inp.maxSessionMinutes < 15))
      errs.push(`${p.id}: лимит сессии`);
  }
  return errs;
}
