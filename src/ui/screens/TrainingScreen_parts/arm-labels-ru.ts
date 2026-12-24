/**
 * arm-labels-ru.ts — единые русские подписи для ARM v2/v3 UI.
 * Без raw hex и запрещённых APK API.
 */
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
  balanced: 'Баланс',
  hook: 'Hook (крюк)',
  toproll: 'Toproll (верх)',
  press: 'Press (пресс)',
};

export const ARM_GYM_RU: Record<string, string> = {
  full_gym: 'Полный зал',
  home_minimal: 'Дом',
  travel: 'Минимум / поездка',
};

export const ARM_VOLUME_RU: Record<string, string> = {
  mev: 'MEV (минимум)',
  mav: 'MAV (база)',
  mrv: 'MRV (максимум)',
};

export const ARM_LOAD_STRATEGY_RU: Record<string, string> = {
  auto: 'Авто',
  linear: 'Линейная',
  double_progression: 'Двойная прогрессия',
  wave: 'Волновая',
  mixed_weekly: 'Микс качеств',
  rpe_based: 'RIR / RPE',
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
  transition: 'Переход',
  base: 'База',
  prep: 'Подготовка',
  competition: 'Соревнования',
};

export const ARM_CHARACTER_RU: Record<string, string> = {
  тяж: 'тяжёлая',
  техника: 'техника',
  памп: 'памп',
  лёг: 'лёгкая',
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
  band: 'Резина',
  machine: 'Тренажёр',
  grip_tool: 'Снаряд хвата',
  table: 'Арм-стол',
};

export const ARM_SESSION_TAG_RU: Record<string, string> = {
  TableHeavy: 'Стол · тяжёлая',
  TableTech: 'Стол · техника',
  GripHeavy: 'Хват · тяжёлая',
  GripTech: 'Хват · техника',
  Support: 'Поддержка / ОФП',
  LegsCore: 'Ноги и кор (якорь)',
  Test: 'Тестовая сессия',
  Recovery: 'Восстановление',
};

export const ARM_SCORE_BAND_RU: Record<string, string> = {
  excellent: 'Отлично',
  good: 'Хорошо',
  fair: 'Удовлетворительно',
  weak: 'Требует правок',
};

export const ARM_PROVENANCE_RU: Record<string, string> = {
  faithful: 'Точный протокол',
  catalog: 'Каталог ARM',
  finalizer: 'Автоподбор',
  coach: 'Тренер',
  manual: 'Вручную',
  imported: 'Импорт',
};

export function armRu(map: Record<string, string>, value: unknown, fallback = '—'): string {
  const key = String(value ?? '').trim();
  if (!key) return fallback;
  return map[key] || map[key.toLowerCase()] || key;
}

export function armSessionLabelRu(tag: unknown): string {
  const key = String(tag ?? '').trim();
  if (!key) return 'Сессия';
  return ARM_SESSION_TAG_RU[key] || key;
}

export function armLoadKindRu(kind: unknown): string {
  const key = String(kind ?? '').toLowerCase();
  if (key === 'pct' || key === 'percent') return '% от максимума';
  if (key === 'rir') return 'по RIR';
  if (key === 'rpe') return 'по RPE';
  if (key === 'kg' || key === 'weight') return 'вес (кг)';
  if (key === 'hold' || key === 'iso') return 'изометрия';
  if (key === 'bw' || key === 'bodyweight') return 'свой вес';
  return key || 'по ощущениям';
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
