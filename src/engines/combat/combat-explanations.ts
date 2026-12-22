/**
 * combat-explanations.ts — структурированные пояснения «Почему так» для плана
 * единоборств (путь «Генерация по данным»).
 *
 * Правило честности: модуль не выдумывает числа и медицинские нормы. Он
 * описывает, какие входные параметры реально попали в план, как их читает
 * движок (правила из combat-builder/finalize/ped-adaptation) и чего не хватает
 * для точности. ПЕД-блок — только образовательный контекст и предупреждения,
 * без дозировок и схем.
 */
import type { CombatExercise, CombatInput, CombatPlan } from './combat.types';
import { COMBAT_PATTERNS } from './combat-split-patterns';
import { getCombatStyleVariant } from './combat-discipline-variants';
import { getCombatExerciseInfo } from './combat-exercise-library';
import { findCombatReadyProgram } from './combat-ready-programs';
import {
  DELOAD_TYPE_RULES,
  PROGRESSION_STRATEGY_RULES,
  type CombatDeloadRule,
  type CombatProgressionRule,
} from './combat-volume-strategy';

export interface CombatExplanationItem {
  id: string;
  label: string;
  value: string;
  effect: string;
  basis: string;
  active: boolean;
}

export interface CombatExplanationGroup {
  id: string;
  title: string;
  icon: string;
  items: CombatExplanationItem[];
}

export interface CombatDataGap {
  id: string;
  text: string;
}

export interface CombatExerciseWhy {
  title: string;
  lines: { label: string; text: string }[];
}

export const COMBAT_PED_DISCLAIMER =
  'ПЕД-контекст — только образовательная поправка планировщика к ориентиру объёма в пределах дисциплинарного капа. ' +
  'Планировщик не назначает дозировки, схемы и ПКТ; здоровье, антидопинговые правила (WADA) и анализы — к врачу и профильному специалисту.';

const DISC_LABEL: Record<string, string> = {
  boxing: 'Бокс',
  mma: 'ММА',
  wrestling: 'Борьба',
  kickboxing: 'Кикбоксинг',
  general: 'Общая',
};
const GOAL_LABEL: Record<string, string> = {
  power: 'Взрывная сила',
  endurance: 'Силовая выносливость',
  maintenance: 'Поддержание',
  camp: 'Кэмп к бою',
  weight_cut: 'Весогонка',
};
const LEVEL_LABEL: Record<string, string> = {
  beginner: 'Новичок',
  intermediate: 'Средний',
  advanced: 'Продвинутый',
  enhanced: 'На курсе',
};
const PHASE_LABEL: Record<string, string> = {
  accumulation: 'Накопление',
  transmutation: 'Трансформация',
  realization: 'Реализация',
  gpp: 'ОФП',
  power: 'Сила',
  taper: 'Тапер',
  deload: 'Разгрузка',
  conjugate: 'Сопряжённая',
  linear: 'Линейная',
};
const MODEL_LABEL: Record<string, string> = {
  atr_10: 'ATR 5/3/2',
  linear_12: 'Линейная 12',
  linear: 'Линейная',
  conjugate: 'Сопряжённая',
  camp_8: 'Кэмп 8 нед',
};
const METHOD_LABEL: Record<string, string> = {
  compound_first: 'База первой',
  pre_exhaust: 'Предутомление',
  post_exhaust: 'Постутомление',
};
const DUP_LABEL: Record<string, string> = {
  off: 'выкл',
  power_endurance: 'сила/выносливость',
  heavy_light: 'тяж/лёгк',
  conjugate: 'сопряжённая',
};
const TECH_LABEL: Record<string, string> = {
  none: 'выкл',
  rest_pause: 'rest-pause',
  myo_reps: 'myo-reps',
  cluster: 'кластеры',
  contrast: 'контраст',
};
const COND_LABEL: Record<string, string> = {
  auto: 'авто',
  off: 'выкл',
  alactic: 'алактальная',
  lactic: 'лактатная',
  aerobic: 'аэробная',
};
const STYLE_LABEL: Record<string, string> = {
  striker: 'Ударник',
  grappler: 'Борец',
  hybrid: 'Гибрид',
};
const VOLUME_GOAL_LABEL: Record<string, string> = { mev: 'MEV', mav: 'MAV', mrv: 'MRV' };
const VOLUME_RAMP_LABEL: Record<string, string> = { off: 'выкл', linear: 'линейная', step: 'ступенчатая' };
const VOLUME_WAVE_LABEL: Record<string, string> = { off: 'выкл', weekly: 'недельная', biweekly: 'двухнедельная' };
const PROGRESSION_LABEL: Record<string, string> = {
  standard: 'стандартная',
  double: 'двойная',
  wave: 'волновая',
  block: 'блочная',
};
const DELOAD_LABEL: Record<string, string> = {
  standard: 'стандартная',
  pump: 'памп',
  neural: 'нейральная',
  full_rest: 'полный отдых',
  mini: 'мини-разгрузка',
};
const PED_PHASE_LABEL: Record<string, string> = {
  on: 'на курсе',
  cruise: 'круиз/поддержание',
  pct: 'ПКТ',
  off: 'вне курса',
};

function volumeGoalEffect(goal: string): string {
  switch (goal) {
    case 'mev':
      return 'Цель объёма MEV: нижняя граница рабочего объёма (ориентир движка, не медицинская норма) — минимальный эффективный объём.';
    case 'mav':
      return 'Цель объёма MAV: рабочая середина между MEV и MRV — базовый ориентир недельного объёма.';
    case 'mrv':
      return 'Цель объёма MRV: верхняя граница восстановимого объёма (ориентир движка, не медицинская норма) — максимальный объём с контролем усталости.';
    default:
      return 'Цель объёма задаёт базу недельного объёма (MEV/MAV/MRV — планировочные ориентиры движка).';
  }
}

function volumeRampEffect(ramp: string): string {
  switch (ramp) {
    case 'off':
      return 'Рампа объёма выключена — объём недель без планового нарастания.';
    case 'linear':
      return 'Линейная рампа: объём недель плавно растёт к целевой базе (MEV/MAV/MRV).';
    case 'step':
      return 'Ступенчатая рампа: объём недель растёт ступенями (правило планировщика).';
    default:
      return 'Рампа объёма задаёт способ выхода на целевую базу недельного объёма.';
  }
}

function volumeWaveEffect(wave: string): string {
  switch (wave) {
    case 'off':
      return 'Волна объёма выключена — без недельного или двухнедельного колебания объёма.';
    case 'weekly':
      return 'Недельная волна: объём чередуется по неделям — нечётные рабочие недели ×0.9, чётные ×1.0 вокруг целевой базы.';
    case 'biweekly':
      return 'Двухнедельная волна: объём чередуется двухнедельными блоками — недели 1–2 блока ×0.9, недели 3–4 ×1.0, далее блоками по 2 недели, вокруг целевой базы.';
    default:
      return 'Волна объёма задаёт периодичность колебания недельного объёма.';
  }
}

function progressionEffect(strategy: string): string {
  const rule = (PROGRESSION_STRATEGY_RULES as Record<string, CombatProgressionRule | undefined>)[strategy];
  if (rule) return rule.note;
  return 'Стратегия прогрессии задаёт правило повышения нагрузки от недели к неделе.';
}

const DELOAD_DESCRIPTION: Record<string, string> = {
  pump: 'Памп-разгрузка: кровоток/техника без тяжёлой нагрузки.',
  neural: 'Нейральная разгрузка: разгрузка ЦНС без потери интенсивности.',
  full_rest: 'Полный отдых: восстановительная неделя с минимальной структурой (не ноль).',
  mini: 'Мини-разгрузка: короткая разгрузка внутри недели.',
};

function deloadEffect(type: string): string {
  const rule = (DELOAD_TYPE_RULES as Record<string, CombatDeloadRule | undefined>)[type];
  if (!rule) return 'Тип разгрузки задаёт планировочный пресет недели восстановления.';
  if (rule.setsMult === 1 && rule.rirFloor == null && rule.weightMult === 1) {
    return `Стандартная разгрузка движка: сеты ×${rule.setsMult}, вес ×${rule.weightMult} — объём как в базовой сборке, без дополнительного среза.`;
  }
  const rir = rule.rirFloor != null ? `, RIR ≥${rule.rirFloor}` : '';
  const desc = DELOAD_DESCRIPTION[type] || 'Разгрузочная неделя.';
  return `${desc} Пресет движка: сеты ×${rule.setsMult}${rir}, вес ×${rule.weightMult} — объём и нагрузка снижены; минимум структуры сохраняется (не ноль).`;
}

function pedPhaseEffect(phase: string): string {
  switch (phase) {
    case 'on':
      return 'Фаза «на курсе»: PED-адаптер учитывает вещества и интенсивность курса в ориентире объёма в пределах дисциплинарного капа; дозы и схемы планировщик не назначает.';
    case 'cruise':
      return 'Фаза «круиз/поддержание»: PED-адаптер учитывает вещества в ориентире объёма в пределах дисциплинарного капа, интенсивность курса не применяется; дозы и схемы не назначаются.';
    case 'pct':
      return 'Фаза ПКТ: вещества и интенсивность курса в снимке сохранены, но PED-надбавка объёма не применяется; планировщик не назначает ПКТ, дозы и схемы.';
    case 'off':
      return 'Вне курса: вещества и интенсивность курса в снимке сохранены, но PED-надбавка объёма не применяется; восстановление и здоровье — к врачу.';
    default:
      return 'Фаза ПЕД задаёт контекст объёма без дозировок и схем.';
  }
}
const GROUP_WHY: Record<string, string> = {
  neck: 'Шея — специфический акцент единоборств (изометрия/динамика по уровню).',
  traps: 'Трапеции/верх спины — поддержка шеи и клинча.',
  shoulders: 'Плечевой пояс — жимовые и стабилизирующие задачи.',
  chest: 'Грудь — жимовое движение.',
  back: 'Спина — тяга и стабилизация корпуса.',
  legs: 'Ноги — база силы/мощности и выносливости.',
  arms: 'Руки — локальный аксессуар под задачу сессии.',
  core: 'Кор/антиротация — передача усилия и устойчивость.',
  grip: 'Хват — специфический акцент борьбы и грэпплинга.',
};

function s(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}
function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function item(
  id: string,
  label: string,
  value: string,
  effect: string,
  basis = 'правило планировщика',
  active = true,
): CombatExplanationItem {
  return { id, label, value, effect, basis, active };
}

function goalEffect(goal: string, input?: CombatInput): string {
  switch (goal) {
    case 'power':
      return 'Низкие повторы 3–6, RIR 2–3, взрывной темп; объём растёт от базы к мощности.';
    case 'endurance':
      return 'Средние 8–15 повторов, RIR 2–3, короткие отдыхи; силовая выносливость.';
    case 'maintenance':
      return 'Минимум 2 сессии/нед, RIR 3–4 — поддержание силы на фоне высокой внезальной нагрузки.';
    case 'camp':
      return 'Кэмп к бою: объём снижается к дате, RIR растёт; тапер строится от даты боя.';
    case 'weight_cut': {
      const wc: any = (input as any)?.weightCutProtocol;
      if (wc) {
        return 'Весогонка: активен протокол сгонки — объём и фазы недель считаются множителем протокола (правила движка), RIR 4, без отказа; КБЖУ/регидратация — по протоколу.';
      }
      return 'Весогонка без протокола: объём ×0.85, RIR 3–4, без отказа; при указании протокола множитель объёма и фазы считает движок.';
    }
    default:
      return 'Цель задаёт диапазоны повторов, RIR и кривую объёма.';
  }
}

function disciplineEffect(discipline: string): string {
  switch (discipline) {
    case 'boxing':
      return 'Акценты: удары руками — шея, кор, ротация; ноги без гипертрофийного перекоса.';
    case 'mma':
      return 'Акценты: удары + борьба + клинч — шея, хват, тяга.';
    case 'wrestling':
      return 'Акценты: тяги и приседы унилатерально, шея и хват.';
    case 'kickboxing':
      return 'Акценты: ноги + ротация кора, шея, баланс.';
    case 'general':
      return 'Универсальная силовая база для единоборств.';
    default:
      return 'Дисциплина задаёт акценты пула упражнений.';
  }
}

function modelEffect(model: string): string {
  switch (model) {
    case 'atr_10':
      return 'ATR 5/3/2: накопление → трансформация → реализация/тапер; делод 3/1 внутри фаз.';
    case 'conjugate':
      return 'Сопряжённая: ротация максимальных, динамических и повторных усилий по неделям.';
    case 'camp_8':
      return 'Кэмп-раскладка: ОФП/сила → мощность → тапер к дате боя.';
    case 'linear_12':
    case 'linear':
      return 'Линейные фазы ОФП → сила → тапер с делодом 3/1.';
    default:
      return 'Модель задаёт раскладку фаз по неделям.';
  }
}

function hasPeds(input: CombatInput): boolean {
  if (Array.isArray(input.peds) && input.peds.length > 0) return true;
  const doses = input.pedDoses;
  if (doses && typeof doses === 'object' && !Array.isArray(doses)) {
    return Object.values(doses).some((v) => num(v) != null && Number(v) > 0);
  }
  return false;
}

/** Классы веществ (ААС/ГР/инсулин/MGF/IGF-1) из peds и положительных ключей pedDoses — без доз/мг. */
function pedClassLabels(peds: string[] | undefined, doses?: Record<string, number> | null): string {
  const tokens = [
    ...(Array.isArray(peds) ? peds : [])
      .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
      .map((p) => p.trim().toLowerCase()),
    ...(doses && typeof doses === 'object' && !Array.isArray(doses)
      ? Object.entries(doses)
          .filter(([, v]) => num(v) != null && Number(v) > 0)
          .map(([k]) => String(k).trim().toLowerCase())
      : []),
  ];
  const has = (keys: string[]) => tokens.some((t) => keys.some((k) => t.includes(k)));
  const classes: string[] = [];
  if (
    has([
      'aas',
      'test',
      'tren',
      'deca',
      'nand',
      'bold',
      'eq',
      'primo',
      'mast',
      'drol',
      'anavar',
      'winstrol',
      'oxan',
      'stan',
      'npp',
      'sustanon',
      'enanthate',
      'cypionate',
      'propionate',
      'drostanolone',
    ])
  )
    classes.push('ААС');
  if (tokens.some((t) => t === 'gh' || t === 'hgh' || t.includes('growth'))) classes.push('ГР');
  if (tokens.some((t) => t === 'ins' || t.includes('insulin'))) classes.push('инсулин');
  if (has(['mgf'])) classes.push('MGF');
  if (has(['igf'])) classes.push('IGF-1');
  return classes.join('/');
}

/** Значение строки PED-контекста: вещества/классы без доз и мг. */
function pedSubstanceValue(input: CombatInput): string {
  const names = (Array.isArray(input.peds) ? input.peds : []).map((p) => String(p).trim()).filter((p) => p.length > 0);
  const classes = pedClassLabels(input.peds, input.pedDoses);
  if (names.length) {
    const uniq = names.filter((n, i, arr) => arr.findIndex((x) => x.toLowerCase() === n.toLowerCase()) === i);
    return classes ? `${uniq.join(', ')} · ${classes}` : uniq.join(', ');
  }
  if (classes) return classes;
  const doseNames =
    input.pedDoses && typeof input.pedDoses === 'object' && !Array.isArray(input.pedDoses)
      ? Object.entries(input.pedDoses)
          .filter(([, v]) => num(v) != null && Number(v) > 0)
          .map(([k]) => String(k).trim())
          .filter(Boolean)
      : [];
  return doseNames.join(', ') || 'вещества не указаны';
}

/** Структурированные пояснения по снимку плана. */
export function buildCombatExplanations(plan: CombatPlan): CombatExplanationGroup[] {
  const raw = plan?.inputSnapshot || ({} as Partial<CombatInput>);
  const input = raw as CombatInput;
  const hasSnapshot = !!plan?.inputSnapshot && Object.keys(plan.inputSnapshot).length > 0;
  const discipline = input.discipline || plan.discipline;
  const goal = input.goal || plan.goal;
  const level = input.level || plan.level;
  // Показываем РАЗРЕШЁННЫЙ план (фактические недели/сплит/частоту), а не сырой
  // снимок: движок мог снизить частоту из-за внезальной нагрузки или уровня.
  const weeks = plan.weeks || num(input.weeks) || 0;
  const model = input.periodizationModel || (goal === 'camp' ? 'camp_8' : weeks >= 9 ? 'atr_10' : 'linear');
  const resolvedPatternId = plan.patternId || input.patternId || '';
  const pattern = COMBAT_PATTERNS.find((p) => p.id === resolvedPatternId);
  const sessionsPerWeek =
    plan.weeksData?.[0]?.sessions?.length || num(input.daysPerWeek) || pattern?.sessionsPerRotation || 0;
  const splitAdjusted = !!(input.patternId && plan.patternId && input.patternId !== plan.patternId);

  const basics: CombatExplanationItem[] = [
    item(
      'discipline',
      'Дисциплина',
      DISC_LABEL[discipline] || discipline,
      disciplineEffect(discipline),
      'акценты пула упражнений',
    ),
    item('goal', 'Цель', GOAL_LABEL[goal] || goal, goalEffect(goal, input), 'диапазоны/RIR/объём'),
    item(
      'level',
      'Уровень',
      LEVEL_LABEL[level] || level,
      'Уровень задаёт капы объёма, допустимые сплиты и стартовые ориентиры; «На курсе» дополнительно разрешает PED-контекст.',
      'капы и сплиты',
    ),
    item(
      'split',
      'Длина и частота',
      `${weeks} нед · ${sessionsPerWeek || '—'} сессий/нед · ${pattern?.name || resolvedPatternId || '—'}`,
      'Длина задаёт раскладку фаз, частота — сплит и недельный бюджет сетов; при высокой внезальной нагрузке частота зала снижается.' +
        (splitAdjusted ? ` Движок скорректировал сплит: выбран ${input.patternId} → итог ${plan.patternId}.` : ''),
      'сплит и бюджет',
    ),
    item('model', 'Периодизация', MODEL_LABEL[model] || String(model), modelEffect(String(model)), 'фазы недель'),
  ];

  // C-P1-3/C-P1-5: вариант стиля/правил дисциплины — только когда вариант относится к дисциплине плана.
  const styleVariant = input.styleVariant ? getCombatStyleVariant(String(input.styleVariant)) : null;
  if (styleVariant && styleVariant.parent === discipline) {
    basics.push(
      item(
        'styleVariant',
        'Вариант стиля',
        styleVariant.label,
        `${styleVariant.rationale}${styleVariant.caveat ? ` Оговорка: ${styleVariant.caveat}` : ''}`,
        'вариант стиля · доказательства: ' + styleVariant.evidence,
      ),
    );
  }

  // C-P1-1: происхождение из готовой программы (вход или provenance плана).
  const sourceInput = input.sourceTemplate;
  const planSource = plan.source;
  if (sourceInput || planSource) {
    const templateId = s(sourceInput?.id) || s(planSource?.templateId);
    const ready = templateId ? findCombatReadyProgram(templateId) : null;
    const templateName = s(planSource?.templateName) || ready?.name || templateId || 'шаблон';
    const author = s(planSource?.author) || ready?.author || '';
    const mode = sourceInput?.mode || planSource?.mode;
    const noteList = [...(sourceInput?.notes || []), ...(planSource?.notes || [])]
      .map((n) => s(n))
      .filter((n, i, arr) => !!n && arr.indexOf(n) === i);
    const valueParts = [templateId && templateName !== templateId ? `${templateName} (${templateId})` : templateName];
    if (author) valueParts.push(`автор: ${author}`);
    if (mode === 'faithful') valueParts.push('режим: точно по шаблону');
    else if (mode === 'adapted') valueParts.push('режим: адаптировано под атлета');
    if (noteList.length) valueParts.push(`заметки: ${noteList.join('; ')}`);
    const modeEffect =
      mode === 'faithful'
        ? ' без изменения параметров шаблона'
        : mode === 'adapted'
          ? ' с адаптацией параметров под атлета'
          : '';
    basics.push(
      item(
        'sourceTemplate',
        'Источник программы',
        valueParts.join(' · '),
        `План собран из готовой программы${modeEffect}; движок применяет гейты безопасности и считает недельный объём.`,
        'combat-ready-programs',
      ),
    );
  }

  // C-P1-4: объёмная стратегия и лимит времени сессии.
  if (input.volumeGoal) {
    const key = String(input.volumeGoal);
    basics.push(
      item('volumeGoal', 'Цель объёма', VOLUME_GOAL_LABEL[key] || key, volumeGoalEffect(key), 'combat-volume'),
    );
  }
  if (input.volumeRamp) {
    const key = String(input.volumeRamp);
    basics.push(
      item('volumeRamp', 'Рампа объёма', VOLUME_RAMP_LABEL[key] || key, volumeRampEffect(key), 'combat-volume'),
    );
  }
  if (input.volumeWave) {
    const key = String(input.volumeWave);
    basics.push(
      item('volumeWave', 'Волна объёма', VOLUME_WAVE_LABEL[key] || key, volumeWaveEffect(key), 'combat-volume'),
    );
  }
  const maxSessionMinutes = num(input.maxSessionMinutes);
  if (maxSessionMinutes != null && maxSessionMinutes > 0) {
    basics.push(
      item(
        'maxSessionMinutes',
        'Лимит сессии',
        `${maxSessionMinutes} мин`,
        'Лимит длительности сессии: движок срезает сеты (аксессуары первыми, минимум 2 сета на упражнение), пока сессия не уложится в лимит; если лимит недостижим — выдаётся предупреждение.',
        'лимит длительности',
      ),
    );
  }
  // C-P2-1: стратегия прогрессии.
  if (input.progressionStrategy) {
    const key = String(input.progressionStrategy);
    basics.push(
      item(
        'progressionStrategy',
        'Стратегия прогрессии',
        PROGRESSION_LABEL[key] || key,
        progressionEffect(key),
        'combat-progression',
      ),
    );
  }

  const load: CombatExplanationItem[] = [];
  // C-P2-1: тип разгрузочной недели.
  if (input.deloadType) {
    const key = String(input.deloadType);
    load.push(item('deloadType', 'Тип разгрузки', DELOAD_LABEL[key] || key, deloadEffect(key), 'combat-progression'));
  }
  // C-P1-6: пер-недельный режим поездки/отеля.
  if (Array.isArray(input.travelWeeks) && input.travelWeeks.length) {
    const travelWeeks = Array.from(
      new Set(input.travelWeeks.map((v) => Number(v)).filter((v) => Number.isInteger(v) && v > 0)),
    ).sort((a, b) => a - b);
    if (travelWeeks.length) {
      load.push(
        item(
          'travelWeeks',
          'Недели поездки',
          `нед ${travelWeeks.join(', ')}`,
          'В эти недели действует режим отеля/поездки: пул упражнений поездки и объём ×0.9 (правило движка) — только для перечисленных недель.',
          'combat-female-travel',
        ),
      );
    }
  }
  if (input.fightStyle) {
    load.push(
      item(
        'fightStyle',
        'Стиль боя',
        STYLE_LABEL[input.fightStyle] || String(input.fightStyle),
        'Стиль перераспределяет акценты объёма и нарратив плана (ударник/борец/гибрид).',
        'пул и объём',
      ),
    );
  }
  if (input.conditioningMode) {
    load.push(
      item(
        'conditioning',
        'Кондиция',
        COND_LABEL[input.conditioningMode] || String(input.conditioningMode),
        input.conditioningMode === 'off'
          ? 'Кондиционные сессии отключены — остаётся только силовая часть.'
          : 'Добавляет кондиционные сессии выбранной модальности (или авто-набор по фазе) и учитывается в длительности/печати.',
        'блок кондиции',
      ),
    );
  }
  if (input.outsideLoad) {
    const ol: any = input.outsideLoad;
    load.push(
      item(
        'outsideLoad',
        'Нагрузка вне зала',
        `${num(ol.sessionsPerWeek) ?? '—'}×/нед`,
        `Внешний объём задаёт множитель объёма зала${plan.outsideMetrics ? ` (итог ×${plan.outsideMetrics.volumeMultiplier})` : ''} и может снизить частоту сплита.`,
        'outside-load',
      ),
    );
  }
  if (input.sparringLoad) {
    const sl: any = input.sparringLoad;
    load.push(
      item(
        'sparringLoad',
        'Спарринг',
        `жёсткий ${num(sl.hardSparSessions) ?? 0} · техн. ${num(sl.techSparSessions) ?? 0} · борьба ${num(sl.wrestlingSessions) ?? 0} /нед`,
        'Спарринг переводится в outside-нагрузку: срезы объёма, ограничения hard spar и сдвиг высокоинтенсивных дней.',
        'combat-sparring',
      ),
    );
  }
  if (input.acwr) {
    load.push(
      item(
        'acwr',
        'ACWR (sRPE)',
        `${input.acwr.ratio} · ${input.acwr.zone}`,
        input.acwr.zone === 'dangerous'
          ? 'Зона перегрузки: объём снижается (×0.6), RIR повышается; возможен авто-делод.'
          : input.acwr.zone === 'caution'
            ? 'Зона внимания: объём ×0.85 и осторожность с интенсивностью.'
            : input.acwr.zone === 'undertrained'
              ? 'Зона недотрена: объём ×1.1.'
              : 'Оптимальная зона: поправка к объёму не требуется.',
        'combat-monitoring',
      ),
    );
  }
  if (input.readiness) {
    load.push(
      item(
        'readiness',
        'Чек-ин готовности',
        `сон ${input.readiness.sleepHours}ч · боль ${input.readiness.soreness010}/10 · энергия ${input.readiness.energy010}/10 · стресс ${input.readiness.stress010}/10`,
        'Чек-ин на сегодня применяется к текущей/ближайшей неделе: коррекция RIR/объёма, без отката тапера и делода.',
        'combat-readiness',
      ),
    );
  }
  if (input.autoDeloadWeek != null) {
    load.push(
      item(
        'autoDeload',
        'Авто-делод',
        `нед ${input.autoDeloadWeek}${input.autoDeloadReasons?.length ? ` · ${input.autoDeloadReasons.join(' · ')}` : ''}`,
        'Триггер мониторинга форсирует разгрузочную неделю и сдвигает фазы ATR после неё.',
        'combat-deload-trigger',
      ),
    );
  }
  if (((input as any).fightDate || '').trim()) {
    load.push(
      item(
        'fightDate',
        'Дата боя',
        `${input.fightDate}${input.taperWeeks ? ` · тапер ${input.taperWeeks} нед` : ''}`,
        'От даты боя строятся тапер, fight-week и переходная неделя; дата участвует в валидации плана.',
        'combat-taper',
      ),
    );
  }
  if (num(input.fightMinutes) != null && (num(input.fightMinutes) || 0) > 0) {
    load.push(
      item(
        'fightMinutes',
        'Длительность поединка',
        `${input.fightMinutes} мин`,
        'Профиль энергосистем по длительности попадает в rationale и интелидж лагеря (с проверяемым источником движка).',
        'combat-science',
      ),
    );
  }
  if (input.seasonMode === 'in_season') {
    load.push(
      item(
        'seasonMode',
        'Режим «в сезоне»',
        `сессии ${input.inSeasonSessions ?? 2}/нед`,
        'Между боями: 1–2 зальные сессии, объём ≤40% бюджета, без делода/тапера — поддержание силы.',
        'combat-periodization',
      ),
    );
  }
  if ((input as any).travelMode === 'hotel') {
    load.push(
      item(
        'travel',
        'Отель/поездка',
        'hotel',
        'Пул упражнений поездки и объём ×0.9 (правило движка).',
        'combat-builder',
      ),
    );
  }
  if ((input as any).testWeekEvery) {
    load.push(
      item(
        'testWeek',
        'Тестовая неделя',
        `каждые ${input.testWeekEvery} нед${input.testWeekResults && Object.keys(input.testWeekResults).length ? ` · введено весов: ${Object.keys(input.testWeekResults).length}` : ''}`,
        'Вставляет тестовую сессию для якоря 1ПМ; подтверждённые веса переживают пересборку и дают %1RM.',
        'combat-test-week',
      ),
    );
  }
  if ((input as any).fightSim === true) {
    load.push(
      item(
        'fightSim',
        'Структурный бой',
        'вкл',
        'Добавляет блок раундов/EMOM в кондицию в пределах длительности сессии.',
        'combat-fight-sim',
      ),
    );
  }

  const health: CombatExplanationItem[] = [];
  if (Array.isArray(input.injuries) && input.injuries.length) {
    health.push(
      item(
        'injuries',
        'Травмы',
        `${input.injuries.length} записей`,
        'Движок исключает или делает щадящими упражнения по травме (снижение веса/объёма, RIR выше).',
        'гейты травм',
      ),
    );
  }
  if (Array.isArray(input.mobilityRestrictions) && input.mobilityRestrictions.length) {
    health.push(
      item(
        'mobility',
        'Ограничения мобильности',
        input.mobilityRestrictions.join(', '),
        'Фильтр пула по биомеханике движений.',
        'гейт мобильности',
      ),
    );
  }
  if ((input as any).avoidAxialLoad === true) {
    health.push(
      item(
        'avoidAxial',
        'Без осевой нагрузки',
        'вкл',
        'Исключает осевые движения (приседания/становые), оставляя унилатерали.',
        'гейт осевой',
      ),
    );
  }
  if ((input as any).lowImpactMode === true) {
    health.push(
      item(
        'lowImpact',
        'Меньше ударной нагрузки',
        'вкл',
        'Убирает прыжковое плио и медбол-слэм, заменяя безударными вариантами.',
        'гейт impact',
      ),
    );
  }
  if (num((input as any).concussionHistory) != null && Number((input as any).concussionHistory) > 0) {
    health.push(
      item(
        'concussion',
        'Сотрясения за 12 мес',
        String((input as any).concussionHistory),
        'Учитывается гейтом безопасности: жёсткий спарринг и риск-упражнения ограничиваются; при показаниях сборка блокируется.',
        'гейт сотрясений',
      ),
    );
  }
  if ((input as any).rtpIncomplete === true) {
    health.push(
      item(
        'rtp',
        'Протокол возврата не завершён',
        'да',
        'RIR ≥3 и запрет жёсткого спарринга до завершения возврата.',
        'RTP-гейт',
      ),
    );
  }
  if (num((input as any).neckExtensionKg) != null && Number((input as any).neckExtensionKg) > 0) {
    health.push(
      item(
        'neckExt',
        'Шея: разгибание',
        `${(input as any).neckExtensionKg} кг`,
        'Сравнивается со скрининговым ориентиром движка; ниже ориентира — приоритет шеи, выше — обычный объём.',
        'скрининг шеи',
      ),
    );
  }
  if (num((input as any).neckFlexExtRatio) != null && Number((input as any).neckFlexExtRatio) > 0) {
    health.push(
      item(
        'neckRatio',
        'Шея: flex/ext',
        String((input as any).neckFlexExtRatio),
        'Соотношение сгибание/разгибание — скрининговый ориентир движка.',
        'скрининг шеи',
      ),
    );
  }
  if (num((input as any).neckLevelOverride) != null && Number((input as any).neckLevelOverride) > 0) {
    health.push(
      item(
        'neckLevel',
        'Уровень шеи (диагностика)',
        String((input as any).neckLevelOverride),
        'Переопределяет авто-выбор уровня шеи (1–4) в пуле и дозировке.',
        'диагностика',
      ),
    );
  }
  if ((input as any).weakSide === 'left' || (input as any).weakSide === 'right') {
    health.push(
      item(
        'weakSide',
        'Слабая сторона',
        (input as any).weakSide === 'left' ? 'левая' : 'правая',
        'Добавляет унилатеральную добивку слабой стороне (правило движка).',
        'диагностика',
      ),
    );
  }
  if (num((input as any).age) != null) {
    const age = Number((input as any).age);
    health.push(
      item(
        'age',
        'Возраст',
        `${age} лет`,
        age > 0 && age < 16
          ? 'Подростковый гейт: без жёстких манипуляций, ограниченные интенсивности; PED/сгонка блокируются правилами движка.'
          : 'Возраст участвует в гейтах безопасности и подсказках восстановления.',
        'гейты возраста',
      ),
    );
  }
  if ((input as any).sex === 'female') {
    health.push(
      item(
        'sex',
        'Пол',
        'женский',
        `Женские заметки движка${(input as any).lutealPhase ? ', лютеиновая фаза отмечена' : ''}${(input as any).cyclePhase ? `, фаза цикла: ${(input as any).cyclePhase}` : ''}.`,
        'женские модуляции',
      ),
    );
  }

  const athlete: CombatExplanationItem[] = [];
  // C-P1-6: персональная калибровка MEV/MAV/MRV (личный ориентир, не норма).
  if (input.mevCalibration && typeof input.mevCalibration === 'object') {
    const validGroups = Object.entries(input.mevCalibration)
      .filter(([group, v]: [string, any]) => {
        if (!s(group) || !v || typeof v !== 'object') return false;
        return (
          num(v.mev) != null &&
          num(v.mav) != null &&
          num(v.mrv) != null &&
          Number(v.mev) >= 0 &&
          Number(v.mav) >= 0 &&
          Number(v.mrv) >= 0
        );
      })
      .map(([group]) => s(group));
    if (validGroups.length) {
      const preview = validGroups.slice(0, 4).join(', ') + (validGroups.length > 4 ? '…' : '');
      athlete.push(
        item(
          'mevCalibration',
          'Калибровка объёма (MEV/MAV/MRV)',
          `групп: ${validGroups.length} (${preview})`,
          'Персональная калибровка границ объёма по группам — личный планировочный ориентир, не норматив: меняет только суммарный недельный бюджет (сумму ориентиров по группам), а групповые проверки MEV/MRV в финализаторе (шея/хват/кор/плио) по-прежнему идут по базовым ориентирам уровня.',
          'combat-volume',
        ),
      );
    }
  }
  if (num(input.bodyweight) != null && Number(input.bodyweight) > 30) {
    athlete.push(
      item(
        'bodyweight',
        'Масса тела',
        `${input.bodyweight} кг`,
        'Используется для весов тела-упражнений, КБЖУ/LEA, скрининга шеи и расчёта сгонки.',
        'вход плана',
      ),
    );
  }
  const wmExactCount = Object.entries(input.workMaxByExercise || {}).filter(([, v]) => num(v) != null).length;
  const wmGroupCount = Object.entries(input.workMax || {}).filter(([, v]) => num(v) != null).length;
  if (wmExactCount || wmGroupCount) {
    const wmParts = [
      wmExactCount ? `точных: ${wmExactCount}` : '',
      wmGroupCount ? `групп: ${wmGroupCount}` : '',
    ].filter(Boolean);
    athlete.push(
      item(
        'workMax',
        'Рабочие максимумы',
        wmParts.join(' · '),
        'Задают стартовые веса; точный максимум по упражнению дополнительно даёт %1RM и e1RM-сравнение.',
        'workMax',
      ),
    );
  }
  if (Array.isArray(input.equipment) && input.equipment.length) {
    athlete.push(
      item(
        'equipment',
        'Оборудование',
        input.equipment.join(', '),
        'Фильтр пула упражнений и подбор замен без недоступного снаряда.',
        'combat-equipment',
      ),
    );
  }
  if (input.equipmentInventory) {
    athlete.push(
      item(
        'inventory',
        'Инвентарь зала',
        'задан',
        'Шаг веса (блины/гантели/гири) учитывается при расчёте и прогрессии.',
        'combat-inventory',
      ),
    );
  }
  if (input.weightCutKg || input.weightCutProtocol) {
    const wc: any = input.weightCutProtocol;
    athlete.push(
      item(
        'weightCut',
        'Весогонка',
        wc
          ? `${wc.targetLossKg ?? input.weightCutKg ?? '—'} кг · протокол: вода ${wc.waterMode ?? '—'}, Na ${wc.sodiumMode ?? '—'}, угли ${wc.carbMode ?? '—'}`
          : `${input.weightCutKg} кг`,
        'Перестраивает фазы camp/taper/fight_week, объём, КБЖУ и регидратацию в рамках правил движка.',
        'combat-weight-cut',
      ),
    );
  }
  if (input.weightClass || input.weightClassLimitKg) {
    athlete.push(
      item(
        'weightClass',
        'Весовая категория',
        [
          input.weightClass,
          num(input.weightClassLimitKg) ? `${input.weightClassLimitKg} кг` : '',
          input.weightClassRuleset,
        ]
          .filter(Boolean)
          .join(' · '),
        'Лимит категории сравнивается с прогнозом сгонки; правила категорий входят в идентичность плана.',
        'combat-weight-class',
      ),
    );
  }
  if (num((input as any).bodyFat) != null || num((input as any).leanMass) != null) {
    athlete.push(
      item(
        'composition',
        'Состав тела',
        [
          num((input as any).bodyFat) != null ? `жир ${(input as any).bodyFat}%` : '',
          num((input as any).leanMass) != null ? `тощая ${(input as any).leanMass} кг` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        'Профильные данные влияют на восстановленческую/нутритивную поправку объёма (правило движка).',
        'профиль',
      ),
    );
  }
  if (input.methodology && input.methodology !== 'compound_first') {
    athlete.push(
      item(
        'methodology',
        'Методика порядка',
        METHOD_LABEL[input.methodology] || input.methodology,
        'Меняет порядок упражнений в сессии (база/предутомление/постутомление).',
        'orderCombatSession',
      ),
    );
  }
  if (input.dupMode && input.dupMode !== 'off') {
    athlete.push(
      item(
        'dup',
        'DUP',
        DUP_LABEL[input.dupMode] || input.dupMode,
        'Волновая ротация интенсивности по дням недели с сохранением зон плио/шеи и холдов.',
        'combat-dup',
      ),
    );
  }
  if (input.intensityTech && input.intensityTech !== 'none') {
    athlete.push(
      item(
        'intensityTech',
        'Интенсив-техника',
        TECH_LABEL[input.intensityTech] || input.intensityTech,
        'Добавляет технику на последний подход/серию (без отказа в тапере/делоде).',
        'combat-intensity',
      ),
    );
  }

  const pedItems: CombatExplanationItem[] = [];
  const pedPhaseKey = input.pedPhase ? String(input.pedPhase) : '';
  const pedBonusDisabled = pedPhaseKey === 'pct' || pedPhaseKey === 'off';
  if (hasPeds(input)) {
    pedItems.push(
      item(
        'peds',
        'Вещества из профиля',
        pedSubstanceValue(input),
        pedBonusDisabled
          ? 'PED-адаптер не повышает ориентир объёма в текущей фазе (ПКТ/вне курса); дозы и схемы не назначаются.'
          : 'PED-адаптер повышает ориентир недельного объёма в пределах дисциплинарного капа (масса в единоборствах не всегда плюс); дозы и схемы не назначаются.',
        'combat-ped-adaptation',
      ),
    );
  }
  if (input.courseIntensity) {
    pedItems.push(
      item(
        'courseIntensity',
        'Интенсивность курса',
        input.courseIntensity,
        pedBonusDisabled
          ? 'Интенсивность курса сохранена в снимке, но при фазе ПКТ/вне курса PED-надбавка объёма не применяется.'
          : 'Мягкая/тяжёлая поправка ориентира объёма (±3% к множителю адаптера); «авто» — без надбавки интенсивности.',
        'combat-ped-adaptation',
      ),
    );
  }
  if (!hasPeds(input) && level === 'enhanced') {
    pedItems.push(
      item(
        'enhancedNoList',
        'Уровень «На курсе»',
        'вещества не указаны',
        'Выбран уровень «На курсе», но список веществ пуст — PED-надбавка объёма не применяется, используются только капы уровня.',
        'честная граница',
        false,
      ),
    );
  }
  // C-P1-2: фаза ПЕД-контекста (образовательная поправка, без доз/схем).
  if (input.pedPhase) {
    const key = String(input.pedPhase);
    pedItems.push(
      item(
        'pedPhase',
        'Фаза ПЕД-контекста',
        PED_PHASE_LABEL[key] || key,
        pedPhaseEffect(key),
        'combat-ped-adaptation',
        key === 'on' || key === 'cruise',
      ),
    );
  }
  if (!pedItems.length) {
    pedItems.push(
      item(
        'pedNone',
        'ПЕД-контекст',
        'не задан',
        'Вещества из профиля не переданы; адаптация объёма идёт как для натурального атлета (кроме выбранного уровня).',
        'профиль пуст',
        false,
      ),
    );
  }
  pedItems.push(item('pedDisclaimer', 'Граница', 'только контекст', COMBAT_PED_DISCLAIMER, 'безопасность', false));

  const groups: CombatExplanationGroup[] = [
    { id: 'basics', title: 'Основа плана', icon: '🎯', items: basics },
    {
      id: 'load',
      title: 'Нагрузка и восстановление',
      icon: '📈',
      items: load.length
        ? load
        : [
            item(
              'noLoad',
              'Внешние факторы',
              'не заданы',
              'Вне зальная нагрузка, спарринг и мониторинг не переданы — план собран от базовых параметров.',
              'снимок пуст',
              false,
            ),
          ],
    },
    {
      id: 'health',
      title: 'Здоровье и ограничения',
      icon: '🛡',
      items: health.length
        ? health
        : [
            item(
              'noHealth',
              'Ограничения',
              'не отмечены',
              'Травмы/мобильность/гейты не переданы; действуют только возрастные и общие правила.',
              'снимок пуст',
              false,
            ),
          ],
    },
    {
      id: 'athlete',
      title: 'Атлет, инвентарь и данные',
      icon: '🏋️',
      items: athlete.length
        ? athlete
        : [
            item(
              'noAthlete',
              'Данные атлета',
              'минимум',
              'Масса, максимумы и оборудование не заданы — веса считаются по умолчанию движка.',
              'снимок пуст',
              false,
            ),
          ],
    },
    { id: 'ped', title: 'ПЕД / фарма-контекст', icon: '💊', items: pedItems },
  ];
  if (!hasSnapshot) {
    groups[0].items.unshift(
      item(
        'noSnapshot',
        'Снимок параметров',
        'не сохранён',
        'Этот план создан до появления снимка параметров: показаны только базовые поля; влияния остальных вводов неизвестны — пересоберите план.',
        'честная граница',
        false,
      ),
    );
  }
  return groups;
}

/** Чего не хватает для точности — честные «нет данных», а не выдуманные числа. */
export function combatDataGaps(plan: CombatPlan): CombatDataGap[] {
  const input = (plan?.inputSnapshot || {}) as Partial<CombatInput>;
  const gaps: CombatDataGap[] = [];
  if (!plan?.inputSnapshot || !Object.keys(plan.inputSnapshot).length) {
    gaps.push({ id: 'snapshot', text: 'Снимок параметров не сохранён — часть пояснений недоступна.' });
    return gaps;
  }
  if (!(typeof input.bodyweight === 'number' && input.bodyweight > 30)) {
    gaps.push({
      id: 'bodyweight',
      text: 'Масса тела не указана — КБЖУ/LEA и расчёт веса тела-упражнений не строятся.',
    });
  }
  if (!input.workMaxByExercise || !Object.keys(input.workMaxByExercise).length) {
    gaps.push({
      id: 'workMaxExact',
      text: 'Нет точных рабочих максимумов по упражнениям — %1RM/e1RM не показываются, веса идут от групп/коэффициентов.',
    });
  }
  if (!input.acwr) {
    gaps.push({ id: 'acwr', text: 'Нет истории sRPE для ACWR — поправка по нагрузке не применяется.' });
  }
  if (!input.readiness) {
    gaps.push({
      id: 'readiness',
      text: 'Нет чек-ина готовности на сегодня — авторегуляция по сну/боли/энергии/стрессу не применяется.',
    });
  }
  if (!input.testWeekEvery) {
    gaps.push({ id: 'testWeek', text: 'Тестовая неделя выключена — якорь 1ПМ обновляется только вручную.' });
  }
  if (!(typeof input.hrvMs === 'number' && input.hrvMs > 0)) {
    gaps.push({ id: 'hrv', text: 'Нет HRV-истории — восстановленческая поправка по HRV не применяется.' });
  }
  if (plan.goal === 'camp' || plan.goal === 'weight_cut') {
    if (!input.fightDate)
      gaps.push({
        id: 'fightDate',
        text: 'Дата боя не указана — тапер/fight-week строятся по общим правилам, а не от даты.',
      });
  }
  return gaps;
}

/** Пояснение к упражнению для карточки плана. `weekNumber` — номер недели из
 *  карточки (PlanView передаёт wk.week), иначе ищем по ссылке на объект, затем по id. */
export function combatExerciseWhy(ex: CombatExercise, plan: CombatPlan, weekNumber?: number): CombatExerciseWhy {
  const lines: { label: string; text: string }[] = [];
  const week =
    typeof weekNumber === 'number'
      ? plan.weeksData?.find((w) => w.week === weekNumber)
      : plan.weeksData?.find((w) => w.sessions?.some((s) => s.exercises?.some((e) => e === ex))) ||
        plan.weeksData?.find((w) => w.sessions?.some((s) => s.exercises?.some((e) => e.id === ex.id)));
  const phaseKey = week?.phase || '';
  const phaseLabel = PHASE_LABEL[phaseKey] || phaseKey || 'фаза плана';

  const roleText = ex.role === 'primary' ? 'основное (базовое) движение сессии' : 'аксессуар под задачу сессии';
  const groupText = GROUP_WHY[ex.group] || `Группа: ${ex.group || '—'}.`;
  const library = getCombatExerciseInfo(ex.id, ex.name);
  lines.push({ label: 'Зачем', text: `${roleText}. ${groupText} ${library.why}` });
  const doseText =
    ex.holdSeconds != null
      ? `${ex.sets} × ${ex.holdSeconds}с (холд), RIR ${ex.rir}`
      : `${ex.sets} × ${ex.reps}, RIR ${ex.rir}`;
  lines.push({ label: 'Дозировка', text: `${doseText}.` });
  const isHold = ex.holdSeconds != null;
  const setPct = ex.workSets?.map((s) => s.pct).find((v) => typeof v === 'number' && Number.isFinite(v)) ?? null;
  const pct = isHold ? null : (ex.pct ?? setPct ?? null);
  const targetVelocity = isHold
    ? null
    : (ex.workSets?.map((s) => s.targetVelocity).find((v) => typeof v === 'number' && Number.isFinite(v)) ?? null);
  const techParts = [
    ex.tempo ? `темп ${ex.tempo}` : '',
    ex.restSeconds ? `отдых ${ex.restSeconds}с` : '',
    pct != null ? `≈${pct}% 1ПМ` : '',
    targetVelocity != null ? `≈${targetVelocity} м/с` : '',
    ex.weight ? `${ex.weight} кг` : '',
  ].filter(Boolean);
  if (techParts.length) lines.push({ label: 'Параметры', text: techParts.join(' · ') + '.' });
  lines.push({
    label: 'Почему так',
    text: `Фаза недели: ${phaseLabel}. Диапазон повторов и RIR задан фазой и целью; вес — от рабочего максимума, массы тела или коэффициента снаряда.`,
  });
  if (ex.technique) lines.push({ label: 'Техника', text: ex.technique });
  const libTechnique = s(ex.technique);
  lines.push({ label: 'Мышцы', text: library.muscles.join(', ') });
  if (library.how && library.how !== libTechnique) {
    lines.push({ label: 'Биомеханика', text: library.how });
  }
  lines.push({ label: 'Риски', text: library.risks.join('; ') });
  lines.push({
    label: 'Доказательность',
    text: `${library.evidence}${library.caveat ? ` · ${library.caveat}` : ''}`,
  });
  if (ex.comment) lines.push({ label: 'Статус', text: ex.comment });
  lines.push({
    label: 'Прогрессия',
    text: 'Обычно, когда все подходы в верхнем конце диапазона при RIR ≤2, движок добавляет шаг веса (по факту дневника или мезоциклу). Исключения: изометрии/холды, плио, упражнения с весом тела, щадящий режим травмы, незавершённый RTP и ACWR «перегруз» — там прогрессия не форсируется; в делоде/тапере/весогонке приостанавливается.',
  });
  lines.push({
    label: 'Альтернативы',
    text: 'Замену можно выбрать в карточке упражнения: кандидаты фильтруются оборудованием, травмами и шаблоном движения.',
  });
  return { title: ex.name, lines };
}

/** Компактный текст для отчёта/печати: активные пункты «•», неприменённые/границы — «○». */
export function combatExplanationSummary(plan: CombatPlan): string {
  const groups = buildCombatExplanations(plan);
  const out: string[] = [];
  for (const g of groups) {
    const lines = g.items.map((i) => `${i.active ? '•' : '○'} ${i.label}: ${i.value} — ${i.effect}`);
    if (lines.length) out.push(`${g.title}:\n${lines.join('\n')}`);
  }
  const gaps = combatDataGaps(plan);
  if (gaps.length) out.push(`Нет данных:\n${gaps.map((g) => `• ${g.text}`).join('\n')}`);
  return out.join('\n\n');
}
