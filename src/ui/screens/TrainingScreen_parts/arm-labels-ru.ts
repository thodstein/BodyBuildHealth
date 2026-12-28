/**
 * arm-labels-ru.ts — единые подписи ARM v2/v3 UI (RU по умолчанию + EN-словарь меток + ES через словарь ARM).
 * Язык берётся из ARM-локали (`getArmLang`: ru/en/es); ES идёт через `armLocalize` (ES-словарь → EN → RU).
 * Без raw hex и запрещённых APK API.
 */
import { armLocalize, getArmLang } from '../../../data/arm-i18n';

const EN_BY_MAP = new WeakMap<object, Record<string, string>>();
export function armLocale(): 'ru' | 'en' {
  try {
    return getArmLang() === 'ru' ? 'ru' : 'en';
  } catch {
    return 'ru';
  }
}
export function armT(ru: string, en: string): string {
  try {
    return armLocalize(getArmLang(), ru, en);
  } catch {
    return ru;
  }
}
export const ARM_DISC_RU: Record<string, string> = {
  armwrestling: 'Армрестлинг',
  armlifting: 'Армлифтинг',
  hybrid: 'Гибрид',
};

export const ARM_GOAL_RU: Record<string, string> = {
  strength: 'Сила',
  peaking: 'Пик к старту',
  hypertrophy: 'Гипертрофия',
  endurance: 'Выносливость',
  maintenance: 'Поддержание',
};

export const ARM_LEVEL_RU: Record<string, string> = {
  beginner: 'Новичок',
  intermediate: 'Средний',
  advanced: 'Продвинутый',
  enhanced: 'На курсе',
};

export const ARM_TECH_RU: Record<string, string> = {
  balanced: 'Универсальный',
  hook: 'Крюк (hook)',
  toproll: 'Верх (toproll)',
  press: 'Пресс (press)',
};

export const ARM_GYM_RU: Record<string, string> = {
  full_gym: 'Полный зал',
  home_minimal: 'Дом',
  travel: 'Минимум / поездка',
};

export const ARM_EQUIP_PROFILE_RU: Record<string, string> = {
  full_gym: 'Полный зал',
  home_minimal: 'Дом / минимум',
  travel: 'Поездка / минимум',
};

export const ARM_VOLUME_RU: Record<string, string> = {
  mev: 'MEV (минимум)',
  mav: 'MAV (база)',
  mrv: 'MRV (максимум)',
};

export const ARM_VOLUME_HINT_RU: Record<string, string> = {
  mev: 'Минимальный эффективный объём — старт с низкой усталостью и запасом на восстановление.',
  mav: 'Рабочая база — баланс стимула и восстановления, подходит большинству.',
  mrv: 'Максимальный восстановимый объём — для опытных и при хорошем восстановлении.',
};

export const ARM_VOLUME_HINT_EN: Record<string, string> = {
  mev: 'Minimum effective volume — start with low fatigue and room for recovery.',
  mav: 'Working base — balance of stimulus and recovery, suitable for most.',
  mrv: 'Maximum recoverable volume — for experienced athletes with good recovery.',
};

export const ARM_LOAD_STRATEGY_RU: Record<string, string> = {
  auto: 'Авто',
  linear: 'Линейная',
  double_progression: 'Двойная прогрессия',
  wave: 'Волновая',
  mixed_weekly: 'Микс качеств',
  rpe_based: 'RIR / RPE',
};

export const ARM_LOAD_STRATEGY_HINT_RU: Record<string, string> = {
  auto: 'Движок сам выбирает прогрессию по цели, уровню и фазе плана.',
  linear: 'Планомерный рост нагрузки от недели к неделе.',
  double_progression: 'Сначала растут повторы в диапазоне, затем вес.',
  wave: 'Волнообразная нагрузка: тяжёлые и лёгкие недели чередуются.',
  mixed_weekly: 'Внутри недели разные качества: сила, скорость/старт, техника, объём.',
  rpe_based: 'Нагрузка корректируется по RIR/RPE и самочувствию.',
};

export const ARM_LOAD_STRATEGY_HINT_EN: Record<string, string> = {
  auto: 'The engine picks progression based on goal, level and plan phase.',
  linear: 'Steady load increase from week to week.',
  double_progression: 'Reps increase within the range first, then weight.',
  wave: 'Wave-like loading: heavy and light weeks alternate.',
  mixed_weekly: 'Different qualities within the week: strength, speed/start, technique, volume.',
  rpe_based: 'Load is adjusted by RIR/RPE and how you feel.',
};

export const ARM_RAMP_RU: Record<string, string> = {
  standard: 'Стандартный вход',
  preloaded: 'С предзагрузкой',
  flat: 'Ровный старт',
};

export const ARM_PHASE_RU: Record<string, string> = {
  accumulation: 'Накопление',
  intensification: 'Интенсификация',
  realization: 'Реализация',
  peaking: 'Пик',
  taper: 'Тейпер',
  deload: 'Делоад',
  hypertrophy: 'Гипертрофия',
  strength: 'Сила',
  endurance: 'Выносливость',
  maintenance: 'Поддержание',
  transition: 'Переход',
  base: 'База',
  prep: 'Подготовка',
  competition: 'Соревнования',
};

export const ARM_CHARACTER_RU: Record<string, string> = {
  тяж: 'тяжёлая',
  тяжёлая: 'тяжёлая',
  техника: 'техника',
  памп: 'памп',
  лёг: 'лёгкая',
  лёгкая: 'лёгкая',
  light: 'лёгкая',
  heavy: 'тяжёлая',
  technique: 'техника',
  pump: 'памп',
};

export const ARM_PED_STATUS_RU: Record<string, string> = {
  none: 'Не принимаю',
  declared: 'Указан',
  declined: 'Скрыто',
};

export const ARM_PED_PHASE_RU: Record<string, string> = {
  off: 'Вне курса',
  on_course: 'Курс',
  cruise: 'Круиз / мост',
  trt: 'ТЗТ',
  pct: 'ПКТ',
  unknown: 'Не указано',
};

export const ARM_EQUIP_RU: Record<string, string> = {
  bodyweight: 'Свой вес',
  barbell: 'Штанга',
  dumbbell: 'Гантели',
  kettlebell: 'Гиря',
  cable: 'Блок / трос',
  band: 'Резиновая лента',
  machine: 'Тренажёр',
  grip_tool: 'Снаряд хвата',
  table: 'Арм-стол',
  other: 'Другое',
  none: 'Без снаряда',
};

export const ARM_IMPLEMENT_RU: Record<string, string> = {
  rolling_thunder: 'Rolling Thunder',
  apollon_axle: 'Apollon Axle',
  saxon_bar: 'Saxon Bar',
  hub: 'Hub (диск)',
  pinch_block: 'Pinch Block',
  ironmind_block: 'IronMind Block',
  coc_bullet: 'CoC Silver Bullet',
  farmer_handles: 'Farmer handles',
  fat_gripz: 'Fat Gripz',
  none: 'без снаряда',
};

export const ARM_CONTRAINDICATION_RU: Record<string, string> = {
  acute_pain: 'острая боль',
  elbow: 'локоть',
  wrist: 'запястье',
  hand: 'кисть',
  shoulder: 'плечо',
  humerus: 'плечевая кость',
  tendon: 'сухожилия',
  thumb: 'большой палец',
  lower_back: 'поясница',
  pregnancy: 'беременность',
  return_to_load: 'возврат к нагрузке',
};

export const ARM_PROVENANCE_RU: Record<string, string> = {
  faithful: 'Точный протокол',
  catalog: 'Каталог ARM',
  finalizer: 'Автоподбор',
  coach: 'Тренер',
  manual: 'Вручную',
  imported: 'Импорт',
  official_rules: 'Официальные правила',
  evidence: 'Доказательный подход',
  practice: 'Практика',
  project_method: 'Методика проекта',
};

export const ARM_ROLE_RU: Record<string, string> = {
  primary: 'основное',
  accessory: 'вспомогательное',
  table: 'стол',
  prehab: 'профилактика',
  test: 'тест',
};

export const ARM_EXERCISE_DIFFICULTY_RU: Record<string, string> = {
  beginner: 'новичок',
  intermediate: 'средний',
  advanced: 'продвинутый',
  enhanced: 'на курсе',
};

export const ARM_EXERCISE_TYPE_RU: Record<string, string> = {
  compound: 'многосуставное',
  isolation: 'изолирующее',
  static: 'статика',
  cardio: 'кардио',
  mobility: 'мобильность',
};

export const ARM_JOINT_STRESS_RU: Record<string, string> = {
  low: 'низкая нагрузка на суставы',
  medium: 'средняя нагрузка на суставы',
  high: 'высокая нагрузка на суставы',
};

export const ARM_TABLE_TRANSFER_RU: Record<string, string> = {
  direct: 'прямой перенос на стол',
  partial: 'частичный перенос на стол',
  general: 'общая база',
};

export const ARM_LOAD_KIND_RU: Record<string, string> = {
  pctworkmax: '% от рабочего максимума',
  pct1rm: '% от 1ПМ',
  benchmarkpct: '% от тестового результата',
  kg: 'вес в кг',
  bodyweight: 'свой вес',
  band: 'резиновая лента',
  holdsec: 'статика на время',
  pct: '% от максимума',
  percent: '% от максимума',
  rir: 'по RIR',
  rpe: 'по RPE',
  weight: 'вес (кг)',
  hold: 'изометрия',
  iso: 'изометрия',
  bw: 'свой вес',
};

export const ARM_SESSION_TAG_RU: Record<string, string> = {
  TableHeavy: 'Стол · тяжёлая',
  TableTech: 'Стол · техника',
  TableCup: 'Стол · cup',
  TablePronation: 'Стол · пронация',
  TableSupination: 'Стол · супинация',
  GripHeavy: 'Хват · тяжёлая',
  GripTech: 'Хват · техника',
  Support: 'Поддержка / ОФП',
  SupportGrip: 'Хват · поддержка',
  LegsCore: 'Ноги и кор (якорь)',
  Test: 'Тестовая сессия',
  Recovery: 'Восстановление',
  BackPress: 'Тяга на себя / back pressure',
  SidePress: 'Боковое давление',
  Hammer: 'Молот · брахиалис',
  CrushGrip: 'Хват · сжатие',
  PinchGrip: 'Щипок · pinch',
  HubPinch: 'Hub / щипок',
  FullArm: 'Руки · полный объём',
  HybridArm: 'Гибрид · ARM',
  ArmWrestlingBase: 'Армрестлинг · база',
  ArmLiftingBase: 'Армлифтинг · база',
};

export const ARM_SCORE_BAND_RU: Record<string, string> = {
  excellent: 'Отлично',
  good: 'Хорошо',
  fair: 'Удовлетворительно',
  weak: 'Требует правок',
};

export function armRu(map: Record<string, string>, value: unknown, fallback = '—'): string {
  const key = String(value ?? '').trim();
  if (!key) return fallback;
  const ru = map[key] || map[key.toLowerCase()] || key;
  const enMap = EN_BY_MAP.get(map);
  const en = (enMap && (enMap[key] || enMap[key.toLowerCase()])) || ru;
  return armLocalize(getArmLang(), ru, en);
}

export function armSessionLabelRu(tag: unknown): string {
  const key = String(tag ?? '').trim();
  if (!key) return armT('Сессия', 'Session');
  const ru = ARM_SESSION_TAG_RU[key] || key;
  const enMap = EN_BY_MAP.get(ARM_SESSION_TAG_RU);
  const en = (enMap && (enMap[key] || enMap[key.toLowerCase()])) || ru;
  return armLocalize(getArmLang(), ru, en);
}

/** Характер дня по-русски (для подзаголовка сессии без дублирования «Стол · тяжёлая · тяжёлая»). */
export function armCharacterRu(value: unknown): string {
  const key = String(value ?? '').trim();
  if (!key) return '';
  return armRu(ARM_CHARACTER_RU, key, key);
}

/** Подпись типа нагрузки для готовых программ (без raw camelCase-идентификаторов). */
export function armLoadKindRu(kind: unknown): string {
  const key = String(kind ?? '')
    .trim()
    .toLowerCase();
  if (!key) return armT('по ощущениям', 'by feel');
  const ru = ARM_LOAD_KIND_RU[key] || ARM_LOAD_KIND_RU[key.replace(/[_\s-]/g, '')] || 'по ощущениям';
  const enMap = EN_BY_MAP.get(ARM_LOAD_KIND_RU);
  const en = enMap?.[key] || enMap?.[key.replace(/[_\s-]/g, '')] || 'by feel';
  return armLocalize(getArmLang(), ru, en);
}

/** Человекочитаемая нагрузка из спецификации готовой программы (`load`). */
export function armReadyLoadText(load: any): string {
  if (!load || typeof load !== 'object') return armT('по ощущениям', 'by feel');
  const kind = String(load.kind || '').trim();
  const value = Number(load.value);
  const hasVal = Number.isFinite(value) && value > 0;
  const note = load.note ? ` (${String(load.note)})` : '';
  switch (kind) {
    case 'pctWorkMax':
      return armT(
        `${hasVal ? `${value}%` : 'процент'} от рабочего максимума${note}`,
        `${hasVal ? `${value}%` : 'percentage'} of working max${note}`,
      );
    case 'pct1rm':
      return armT(
        `${hasVal ? `${value}%` : 'процент'} от 1ПМ${note}`,
        `${hasVal ? `${value}%` : 'percentage'} of 1RM${note}`,
      );
    case 'benchmarkPct':
      return armT(
        `${hasVal ? `${value}%` : 'процент'} от тестового результата${note}`,
        `${hasVal ? `${value}%` : 'percentage'} of test result${note}`,
      );
    case 'kg':
      return hasVal ? `${value} ${armT('кг', 'kg')}${note}` : armT(`вес по готовности${note}`, `load by feel${note}`);
    case 'bodyweight':
      return armT('свой вес', 'bodyweight') + note;
    case 'band':
      return armT('резиновая лента', 'resistance band') + note;
    case 'holdSec':
      return hasVal
        ? armT(`статика ${value} с`, `isometric hold ${value}s`) + note
        : armT('статика на время', 'timed isometric hold') + note;
    default:
      return `${armLoadKindRu(kind)}${hasVal ? ` · ${value}` : ''}${note}`;
  }
}

/** Подпись нагрузки для упражнения в собранном `ArmPlan` (workSets/loadMode/оборудование). */
export function armExerciseLoadText(ex: any): string {
  const w = Number(ex?.workSets?.[0]?.weight);
  if (Number.isFinite(w) && w > 0) return `${w} ${armT('кг', 'kg')}`;
  const hold = Number(ex?.holdSeconds);
  if (ex?.loadMode === 'isometric' || (Number.isFinite(hold) && hold > 0)) {
    return Number.isFinite(hold) && hold > 0
      ? armT(`статика ${hold} с`, `isometric hold ${hold}s`)
      : armT('изометрия', 'isometric');
  }
  const eq = String(ex?.equipment || '').toLowerCase();
  if (ex?.loadMode === 'bodyweight' || eq === 'bodyweight') return armT('свой вес', 'bodyweight');
  if (ex?.loadMode === 'band' || eq === 'band') return armT('резиновая лента', 'resistance band');
  if (eq === 'grip_tool' || ex?.loadMode === 'tool')
    return armT(
      `снаряд: ${armRu(ARM_EQUIP_RU, ex?.equipment || 'grip_tool', 'снаряд хвата')}`,
      `tool: ${armRu(ARM_EQUIP_RU, ex?.equipment || 'grip_tool', 'grip tool')}`,
    );
  if (ex?.loadMode === 'external') return armT('вес по ощущениям (не задан)', 'load by feel (not set)');
  return armT('без внешнего веса', 'no external load');
}

/** Список оборудования готовой программы по-русски. */
export function armEquipmentProfilesRu(list: unknown): string {
  if (!Array.isArray(list) || !list.length) return '—';
  return list.map((x) => armRu(ARM_EQUIP_PROFILE_RU, x)).join(', ');
}

/** Список снарядов готовой программы по-русски. */
export function armImplementsRu(list: unknown): string {
  if (!Array.isArray(list) || !list.length) return '—';
  return list.map((x) => armRu(ARM_IMPLEMENT_RU, x)).join(', ');
}

/** Список противопоказаний готовой программы по-русски. */
export function armContraindicationsRu(list: unknown): string {
  if (!Array.isArray(list) || !list.length) return armT('нет', 'none');
  return list.map((x) => armRu(ARM_CONTRAINDICATION_RU, x)).join(', ');
}

export function formatIsoMonday(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || '').trim());
  if (!m) return isoDate;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (Number.isNaN(dt.getTime())) return isoDate;
  const day = dt.getUTCDay(); // 0=Sun..6=Sat
  const diff = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diff);
  const y = dt.getUTCFullYear();
  const mo = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${mo}-${d}`;
}

/* ── EN-словарь подписей (i18n: переключается he_locale_v1, RU по умолчанию) ── */
EN_BY_MAP.set(ARM_DISC_RU, { armwrestling: 'Armwrestling', armlifting: 'Armlifting', hybrid: 'Hybrid' });
EN_BY_MAP.set(ARM_GOAL_RU, {
  strength: 'Strength',
  peaking: 'Meet peaking',
  hypertrophy: 'Hypertrophy',
  endurance: 'Endurance',
  maintenance: 'Maintenance',
});
EN_BY_MAP.set(ARM_LEVEL_RU, {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
  enhanced: 'Enhanced',
});
EN_BY_MAP.set(ARM_TECH_RU, { balanced: 'Balanced', hook: 'Hook', toproll: 'Toproll', press: 'Press' });
EN_BY_MAP.set(ARM_GYM_RU, { full_gym: 'Full gym', home_minimal: 'Home', travel: 'Minimal / travel' });
EN_BY_MAP.set(ARM_EQUIP_PROFILE_RU, {
  full_gym: 'Full gym',
  home_minimal: 'Home / minimal',
  travel: 'Travel / minimal',
});
EN_BY_MAP.set(ARM_VOLUME_RU, { mev: 'MEV (minimum)', mav: 'MAV (base)', mrv: 'MRV (maximum)' });
EN_BY_MAP.set(ARM_VOLUME_HINT_RU, ARM_VOLUME_HINT_EN);
EN_BY_MAP.set(ARM_LOAD_STRATEGY_RU, {
  auto: 'Auto',
  linear: 'Linear',
  double_progression: 'Double progression',
  wave: 'Wave',
  mixed_weekly: 'Mixed qualities',
  rpe_based: 'RIR / RPE',
});
EN_BY_MAP.set(ARM_LOAD_STRATEGY_HINT_RU, ARM_LOAD_STRATEGY_HINT_EN);
EN_BY_MAP.set(ARM_RAMP_RU, { standard: 'Standard ramp-in', preloaded: 'Preloaded', flat: 'Even start' });
EN_BY_MAP.set(ARM_PHASE_RU, {
  accumulation: 'Accumulation',
  intensification: 'Intensification',
  realization: 'Realization',
  peaking: 'Peaking',
  taper: 'Taper',
  deload: 'Deload',
  hypertrophy: 'Hypertrophy',
  strength: 'Strength',
  endurance: 'Endurance',
  maintenance: 'Maintenance',
  transition: 'Transition',
  base: 'Base',
  prep: 'Preparation',
  competition: 'Competition',
});
EN_BY_MAP.set(ARM_CHARACTER_RU, {
  тяж: 'heavy',
  тяжёлая: 'heavy',
  техника: 'technique',
  памп: 'pump',
  лёг: 'light',
  лёгкая: 'light',
  light: 'light',
  heavy: 'heavy',
  technique: 'technique',
  pump: 'pump',
});
EN_BY_MAP.set(ARM_PED_STATUS_RU, { none: 'Not taking', declared: 'Declared', declined: 'Hidden' });
EN_BY_MAP.set(ARM_PED_PHASE_RU, {
  off: 'Off-cycle',
  on_course: 'On cycle',
  cruise: 'Cruise / bridge',
  trt: 'TRT',
  pct: 'PCT',
  unknown: 'Not specified',
});
EN_BY_MAP.set(ARM_EQUIP_RU, {
  bodyweight: 'Bodyweight',
  barbell: 'Barbell',
  dumbbell: 'Dumbbells',
  kettlebell: 'Kettlebell',
  cable: 'Cable',
  band: 'Resistance band',
  machine: 'Machine',
  grip_tool: 'Grip tool',
  table: 'Arm table',
  other: 'Other',
  none: 'No equipment',
});
EN_BY_MAP.set(ARM_IMPLEMENT_RU, {
  rolling_thunder: 'Rolling Thunder',
  apollon_axle: 'Apollon Axle',
  saxon_bar: 'Saxon Bar',
  hub: 'Hub',
  pinch_block: 'Pinch Block',
  ironmind_block: 'IronMind Block',
  coc_bullet: 'CoC Silver Bullet',
  farmer_handles: 'Farmer handles',
  fat_gripz: 'Fat Gripz',
  none: 'No implement',
});
EN_BY_MAP.set(ARM_CONTRAINDICATION_RU, {
  acute_pain: 'acute pain',
  elbow: 'elbow',
  wrist: 'wrist',
  hand: 'hand',
  shoulder: 'shoulder',
  humerus: 'humerus',
  tendon: 'tendons',
  thumb: 'thumb',
  lower_back: 'lower back',
  pregnancy: 'pregnancy',
  return_to_load: 'return to load',
});
EN_BY_MAP.set(ARM_PROVENANCE_RU, {
  faithful: 'Faithful protocol',
  catalog: 'ARM catalog',
  finalizer: 'Auto-picked',
  coach: 'Coach',
  manual: 'Manual',
  imported: 'Imported',
  official_rules: 'Official rules',
  evidence: 'Evidence-informed',
  practice: 'Practice',
  project_method: 'Project method',
});
EN_BY_MAP.set(ARM_ROLE_RU, {
  primary: 'primary',
  accessory: 'accessory',
  table: 'table',
  prehab: 'prehab',
  test: 'test',
});
EN_BY_MAP.set(ARM_EXERCISE_DIFFICULTY_RU, {
  beginner: 'beginner',
  intermediate: 'intermediate',
  advanced: 'advanced',
  enhanced: 'enhanced',
});
EN_BY_MAP.set(ARM_EXERCISE_TYPE_RU, {
  compound: 'compound',
  isolation: 'isolation',
  static: 'isometric',
  cardio: 'cardio',
  mobility: 'mobility',
});
EN_BY_MAP.set(ARM_JOINT_STRESS_RU, {
  low: 'low joint stress',
  medium: 'medium joint stress',
  high: 'high joint stress',
});
EN_BY_MAP.set(ARM_TABLE_TRANSFER_RU, {
  direct: 'direct table transfer',
  partial: 'partial table transfer',
  general: 'general base',
});
EN_BY_MAP.set(ARM_LOAD_KIND_RU, {
  pctworkmax: '% of working max',
  pct1rm: '% of 1RM',
  benchmarkpct: '% of test result',
  kg: 'weight (kg)',
  bodyweight: 'bodyweight',
  band: 'resistance band',
  holdsec: 'timed hold',
  pct: '% of max',
  percent: '% of max',
  rir: 'by RIR',
  rpe: 'by RPE',
  weight: 'weight (kg)',
  hold: 'isometric',
  iso: 'isometric',
  bw: 'bodyweight',
});
EN_BY_MAP.set(ARM_SESSION_TAG_RU, {
  TableHeavy: 'Table · heavy',
  TableTech: 'Table · technique',
  TableCup: 'Table · cup',
  TablePronation: 'Table · pronation',
  TableSupination: 'Table · supination',
  GripHeavy: 'Grip · heavy',
  GripTech: 'Grip · technique',
  Support: 'Support / GPP',
  SupportGrip: 'Grip · support',
  LegsCore: 'Legs & core (anchor)',
  Test: 'Test session',
  Recovery: 'Recovery',
  BackPress: 'Back pressure',
  SidePress: 'Side pressure',
  Hammer: 'Hammer · brachialis',
  CrushGrip: 'Grip · crush',
  PinchGrip: 'Pinch grip',
  HubPinch: 'Hub / pinch',
  FullArm: 'Arms · full volume',
  HybridArm: 'Hybrid · ARM',
  ArmWrestlingBase: 'Armwrestling · base',
  ArmLiftingBase: 'Armlifting · base',
});
EN_BY_MAP.set(ARM_SCORE_BAND_RU, {
  excellent: 'Excellent',
  good: 'Good',
  fair: 'Fair',
  weak: 'Needs fixes',
});
