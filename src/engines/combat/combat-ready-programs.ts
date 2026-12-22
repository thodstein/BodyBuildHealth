/**
 * combat-ready-programs.ts — путь «Готовые программы» планировщика единоборств.
 *
 * Библиотека COMBAT_CYCLE_LIBRARY (25 авторских циклов) расширяется до
 * полноценных карточек: предпросмотр фаз/расписания, фильтры, сравнение и
 * адаптация под атлета. Новых методик и чисел здесь нет — всё выводится из
 * существующих шаблонов, сплитов и функций периодизации движка.
 */
import { COMBAT_CYCLE_LIBRARY, getCombatCycle, type CombatCycleTemplate } from './combat-cycle-library';
import { COMBAT_PATTERNS, recommendCombatPattern } from './combat-split-patterns';
import { phaseForCombatWeekATR, type CombatPeriodizationModel } from './combat-periodization.engine';
import type { CombatInput, CombatSourceTemplate } from './combat.types';

/** RU-подписи фаз — те же строки, что в CombatUI.PHASE_RU (без импорта UI в движок). */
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

export type CombatReadyDiscipline = CombatInput['discipline'];
export type CombatReadyGoal = CombatInput['goal'];
export type CombatReadyLevel = CombatInput['level'];

export interface CombatReadyPhase {
  /** Например «Накопление» или «Накопление / Трансформация». */
  label: string;
  /** Недели диапазоном: «1–4». */
  weeks: string;
  /** Короткая честная подпись о фокусе фазы. */
  focus: string;
}

/** C-P1-1: честный недельный скелет шаблона — фаза + теги тренировочных
 *  слотов сплита. Без упражнений/весов: это не сгенерированный план, а
 *  предпросмотр структуры, которую движок соберёт 1-в-1. */
export interface CombatReadyWeekPreviewSession {
  tag: string;
  label: string;
  character: string;
}

export interface CombatReadyWeekPreview {
  week: number;
  phase: string;
  phaseLabel: string;
  sessions: CombatReadyWeekPreviewSession[];
}

export interface CombatReadyProgram {
  id: string;
  name: string;
  author: string;
  discipline: CombatReadyDiscipline;
  disciplineLabel: string;
  goal: CombatReadyGoal;
  goalLabel: string;
  level: CombatReadyLevel;
  levelLabel: string;
  weeks: number;
  daysPerWeek: 2 | 3 | 4;
  periodizationModel: NonNullable<CombatInput['periodizationModel']>;
  periodizationLabel: string;
  patternId: string;
  patternName: string;
  blurb: string;
  /** «Верх тяж · отдых · Низ тяж · …» — 7 дней сплита. */
  schedulePreview: string;
  /** Теги тренировочных дней сплита (RU). */
  trainingDays: string[];
  /** Реальная раскладка фаз из phaseForCombatWeekATR — не выдумка. */
  phases: CombatReadyPhase[];
  /** C-P1-1: недельный скелет (неделя → фаза → теги тренировочных слотов сплита). */
  weeksPreview: CombatReadyWeekPreview[];
  tags: string[];
  whoFor: string;
  equipmentNote: string;
  sourceNote: string;
}

export interface CombatReadyProgramFilters {
  discipline?: CombatReadyDiscipline | 'all';
  goal?: CombatReadyGoal | 'all';
  level?: CombatReadyLevel | 'all';
  daysPerWeek?: number | 'all';
  weeksMax?: number;
  query?: string;
}

export interface CombatReadyAdaptationAthlete {
  level?: CombatReadyLevel;
  daysPerWeek?: 2 | 3 | 4;
  weeks?: number;
  goal?: CombatReadyGoal;
  fightDate?: string | null;
  sex?: 'male' | 'female';
  age?: number;
  travelMode?: 'off' | 'hotel';
  injuries?: unknown[];
  equipmentInventory?: unknown;
}

export interface CombatReadyAdaptationPatch {
  discipline: CombatReadyDiscipline;
  goal: CombatReadyGoal;
  level: CombatReadyLevel;
  weeks: number;
  daysPerWeek: number;
  periodizationModel: NonNullable<CombatInput['periodizationModel']>;
  patternId: string;
  /** C-P1-1: происхождение из готовой программы (id/режим/снимок заметок). */
  sourceTemplate: CombatSourceTemplate;
}

export interface CombatReadyAdaptationResult {
  mode: 'faithful' | 'adapted';
  patch: CombatReadyAdaptationPatch;
  notes: string[];
}

export interface CombatReadyDiffRow {
  label: string;
  template: string;
  adapted: string;
  changed: boolean;
}

export const READY_DISC_LABEL: Record<CombatReadyDiscipline, string> = {
  boxing: 'Бокс',
  mma: 'ММА',
  wrestling: 'Борьба',
  kickboxing: 'Кикбоксинг',
  general: 'Общая',
};

export const READY_GOAL_LABEL: Record<CombatReadyGoal, string> = {
  power: 'Взрывная сила',
  endurance: 'Силовая выносливость',
  maintenance: 'Поддержание',
  camp: 'Кэмп к бою',
  weight_cut: 'Весогонка',
};

export const READY_LEVEL_LABEL: Record<CombatReadyLevel, string> = {
  beginner: 'Новичок',
  intermediate: 'Средний',
  advanced: 'Продвинутый',
  enhanced: 'На курсе',
};

const MODEL_LABEL: Record<string, string> = {
  atr_10: 'ATR 5/3/2',
  linear_12: 'Линейная 12',
  linear: 'Линейная',
  conjugate: 'Сопряжённая',
  camp_8: 'Кэмп 8 нед',
};

const SESSION_LABEL: Record<string, string> = {
  upper_power: 'Верх тяж',
  lower_power: 'Низ тяж',
  full_power: 'Фулбоди тяж',
  full_conditioning: 'Фулбоди+конд.',
  neck_grip: 'Шея+хват',
  test: 'Тест',
  snatch_day: 'Рывок',
  clean_day: 'Толчок',
  strength_day: 'Сила',
};

const PHASE_FOCUS: Record<string, string> = {
  accumulation: 'объём и база (RIR 2–3)',
  transmutation: 'сила/мощность (RIR 1–2)',
  realization: 'реализация и тапер',
  gpp: 'ОФП и техника',
  power: 'силовая мощность',
  taper: 'снижение объёма к пику',
  deload: 'разгрузочная неделя',
  conjugate: 'ротация макс/динам/повтор. усилий',
};

function norm(s: string): string {
  return String(s || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .trim();
}

function sanitized(s: string | undefined | null, fallback = ''): string {
  if (typeof s !== 'string') return fallback;
  const t = s.trim();
  if (!t || /undefined|null|NaN|\[object Object\]/i.test(t)) return fallback;
  return t;
}

function phaseGroups(tpl: CombatCycleTemplate): CombatReadyPhase[] {
  const model = (tpl.periodizationModel || 'linear') as CombatPeriodizationModel;
  const phases: CombatReadyPhase[] = [];
  for (let w = 1; w <= tpl.weeks; w++) {
    let ph: string;
    try {
      ph = phaseForCombatWeekATR(w, tpl.weeks, tpl.goal, model);
    } catch {
      ph = 'linear' as any;
    }
    const label = PHASE_LABEL[ph] || ph;
    const last = phases[phases.length - 1];
    if (last && last.label === label) {
      const start = last.weeks.split('–')[0];
      last.weeks = `${start}–${w}`;
    } else {
      phases.push({ label, weeks: `${w}`, focus: PHASE_FOCUS[ph] || 'фаза движка' });
    }
  }
  // Одиночные недели превращаем в диапазон «N–N» не нужно: «1» читается и так.
  return phases;
}

function buildWeeksPreview(
  tpl: CombatCycleTemplate,
  pattern: (typeof COMBAT_PATTERNS)[number] | undefined,
  model: CombatPeriodizationModel,
): CombatReadyWeekPreview[] {
  const schedule = pattern?.schedule || [];
  const out: CombatReadyWeekPreview[] = [];
  for (let w = 1; w <= tpl.weeks; w++) {
    let ph: string;
    try {
      ph = phaseForCombatWeekATR(w, tpl.weeks, tpl.goal, model);
    } catch {
      ph = 'linear';
    }
    const sessions: CombatReadyWeekPreviewSession[] = [];
    for (const d of schedule) {
      if (d.kind !== 'тренировка') continue;
      const tag = sanitized(d.sessionTag, '');
      sessions.push({
        tag,
        label: SESSION_LABEL[tag] || sanitized(tag, 'Тренировка'),
        character: sanitized(d.character || '', 'тяж'),
      });
    }
    out.push({
      week: w,
      phase: sanitized(ph, 'linear'),
      phaseLabel: PHASE_LABEL[ph] || sanitized(ph, 'linear'),
      sessions,
    });
  }
  return out;
}

function buildProgram(tpl: CombatCycleTemplate): CombatReadyProgram {
  const pattern = COMBAT_PATTERNS.find((p) => p.id === tpl.patternId);
  const patternName = sanitized(pattern?.name, tpl.patternId);
  const schedule = pattern?.schedule || [];
  const trainingDays = schedule
    .filter((d) => d.kind === 'тренировка')
    .map((d) => SESSION_LABEL[d.sessionTag || ''] || sanitized(d.sessionTag, 'Тренировка'));
  const schedulePreview = schedule.length
    ? schedule
        .map((d) => (d.kind === 'тренировка' ? SESSION_LABEL[d.sessionTag || ''] || 'тренировка' : 'отдых'))
        .join(' · ')
    : 'расписание сплита недоступно';
  const model = (tpl.periodizationModel || 'linear') as NonNullable<CombatInput['periodizationModel']>;
  const disciplineLabel = READY_DISC_LABEL[tpl.discipline] || tpl.discipline;
  const goalLabel = READY_GOAL_LABEL[tpl.goal] || tpl.goal;
  const levelLabel = READY_LEVEL_LABEL[tpl.level] || tpl.level;
  const periodizationLabel = MODEL_LABEL[model] || model;
  const tags = [
    disciplineLabel,
    goalLabel,
    levelLabel,
    `${tpl.weeks} нед`,
    `${tpl.daysPerWeek}×/нед`,
    periodizationLabel,
  ];
  return {
    id: tpl.id,
    name: sanitized(tpl.name, tpl.id),
    author: sanitized(tpl.author, 'без автора'),
    discipline: tpl.discipline,
    disciplineLabel,
    goal: tpl.goal,
    goalLabel,
    level: tpl.level,
    levelLabel,
    weeks: tpl.weeks,
    daysPerWeek: tpl.daysPerWeek,
    periodizationModel: model,
    periodizationLabel,
    patternId: tpl.patternId,
    patternName,
    blurb: sanitized(tpl.blurb, 'Описание отсутствует'),
    schedulePreview,
    trainingDays,
    phases: phaseGroups(tpl),
    weeksPreview: buildWeeksPreview(tpl, pattern, model),
    tags,
    whoFor: `${levelLabel} · ${disciplineLabel} · ${tpl.daysPerWeek} зала/нед · ${tpl.weeks} нед`,
    equipmentNote:
      'Инвентарь не фиксирован шаблоном: движок подбирает пул упражнений по гейту оборудования и инвентарю из шага «Атлет».',
    sourceNote: `Авторская школа: ${sanitized(tpl.author, 'не указана')} · структура параметров, сборка движком 1-в-1 · недельный предпросмотр: фазы и теги сессий шаблона без выдуманных упражнений`,
  };
}

export const COMBAT_READY_PROGRAMS: CombatReadyProgram[] = COMBAT_CYCLE_LIBRARY.map(buildProgram);

export function findCombatReadyProgram(id: string): CombatReadyProgram | null {
  return COMBAT_READY_PROGRAMS.find((p) => p.id === id) || null;
}

export function listCombatReadyPrograms(filters: CombatReadyProgramFilters = {}): CombatReadyProgram[] {
  const f = filters || {};
  const q = norm(f.query || '');
  return COMBAT_READY_PROGRAMS.filter((p) => {
    if (f.discipline && f.discipline !== 'all' && p.discipline !== f.discipline) return false;
    if (f.goal && f.goal !== 'all' && p.goal !== f.goal) return false;
    if (f.level && f.level !== 'all' && p.level !== f.level) return false;
    if (typeof f.daysPerWeek === 'number' && p.daysPerWeek !== f.daysPerWeek) return false;
    if (typeof f.weeksMax === 'number' && f.weeksMax > 0 && p.weeks > f.weeksMax) return false;
    if (q) {
      const hay = norm(
        [p.name, p.author, p.blurb, p.disciplineLabel, p.goalLabel, p.levelLabel, p.patternName, ...p.tags].join(' '),
      );
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function compareCombatReadyPrograms(aId: string, bId: string): { label: string; a: string; b: string }[] | null {
  const a = findCombatReadyProgram(aId);
  const b = findCombatReadyProgram(bId);
  if (!a || !b) return null;
  const phases = (p: CombatReadyProgram) => p.phases.map((ph) => `${ph.label} ${ph.weeks}`).join(' → ');
  return [
    { label: 'Дисциплина', a: a.disciplineLabel, b: b.disciplineLabel },
    { label: 'Цель', a: a.goalLabel, b: b.goalLabel },
    { label: 'Уровень', a: a.levelLabel, b: b.levelLabel },
    { label: 'Недель', a: String(a.weeks), b: String(b.weeks) },
    { label: 'Дней в неделю', a: `${a.daysPerWeek}×`, b: `${b.daysPerWeek}×` },
    { label: 'Периодизация', a: a.periodizationLabel, b: b.periodizationLabel },
    { label: 'Сплит', a: `${a.patternName} (${a.patternId})`, b: `${b.patternName} (${b.patternId})` },
    { label: 'Фазы', a: phases(a), b: phases(b) },
    { label: 'Дни', a: a.trainingDays.join(', '), b: b.trainingDays.join(', ') },
    { label: 'Автор/школа', a: a.author, b: b.author },
    { label: 'Фокус', a: a.blurb, b: b.blurb },
  ];
}

function clampWeeks(n: number): number {
  if (!Number.isFinite(n)) return 6;
  return Math.max(2, Math.min(12, Math.round(n)));
}

/**
 * Применение готовой программы: `faithful` — параметры шаблона без изменений;
 * `adapted` — подстройка дней/уровня/недель/цели под атлета с честными
 * заметками (гейты травм/возраста/пола/отеля применяет движок).
 */
export function applyCombatReadyProgram(
  programId: string,
  athlete: CombatReadyAdaptationAthlete = {},
  mode: 'faithful' | 'adapted' = 'adapted',
): CombatReadyAdaptationResult | null {
  const tpl = getCombatCycle(programId);
  if (!tpl) return null;
  const base: Omit<CombatReadyAdaptationPatch, 'sourceTemplate'> = {
    discipline: tpl.discipline,
    goal: tpl.goal,
    level: tpl.level,
    weeks: tpl.weeks,
    daysPerWeek: tpl.daysPerWeek as number,
    periodizationModel: (tpl.periodizationModel || 'linear') as NonNullable<CombatInput['periodizationModel']>,
    patternId: tpl.patternId,
  };
  if (mode === 'faithful') {
    const notes = ['Параметры шаблона без изменений — сборка движком 1-в-1'];
    return {
      mode,
      patch: { ...base, sourceTemplate: { id: programId, mode, notes: [...notes] } },
      notes,
    };
  }
  const notes: string[] = [];
  const patch = { ...base };
  const a = athlete || {};

  if (a.goal && a.goal !== patch.goal) {
    notes.push(
      `Цель адаптирована: ${READY_GOAL_LABEL[patch.goal]} → ${READY_GOAL_LABEL[a.goal]} (акценты объёма/повторов пересчитает движок)`,
    );
    patch.goal = a.goal;
  }
  if (a.level && a.level !== patch.level) {
    const oldLvl = patch.level;
    patch.level = a.level;
    notes.push(
      `Уровень адаптирован: ${READY_LEVEL_LABEL[oldLvl]} → ${READY_LEVEL_LABEL[a.level]} (капы объёма и сплиты — по уровню)`,
    );
  }
  if (typeof a.weeks === 'number' && Number.isFinite(a.weeks)) {
    const w = clampWeeks(a.weeks);
    if (w !== patch.weeks) {
      notes.push(`Длина цикла: ${patch.weeks} → ${w} нед (2–12); фазы пересчитает движок`);
      patch.weeks = w;
    }
  }
  const wantedDays =
    typeof a.daysPerWeek === 'number' && [2, 3, 4].includes(a.daysPerWeek)
      ? Math.round(a.daysPerWeek)
      : patch.daysPerWeek;
  if (wantedDays !== patch.daysPerWeek) {
    const rec = recommendCombatPattern(wantedDays, 0, patch.level);
    const effectiveDays = rec.sessionsPerRotation;
    const levelNote =
      effectiveDays !== wantedDays
        ? `; для уровня «${READY_LEVEL_LABEL[patch.level]}» доступно ${effectiveDays}×/нед`
        : '';
    notes.push(
      `Дней в неделю: ${patch.daysPerWeek} → ${effectiveDays}${levelNote}; сплит ${patch.patternId} → ${rec.id} (${rec.name}) — подбор по дням и уровню`,
    );
    // Инвариант «дни = sessionsPerRotation»: recommendCombatPattern может
    // вернуть сплит с меньшей частотой (например, 4 дня для новичка → 3×/нед),
    // поэтому в патч пишем фактическую частоту сплита, а не желаемые дни.
    patch.daysPerWeek = effectiveDays;
    patch.patternId = rec.id;
  } else {
    // Уровень мог измениться: если текущий сплит не для него — подбираем
    // допустимый сплит и синхронно правим дни, чтобы не было 4× при 3-сессионном сплите.
    const cur = COMBAT_PATTERNS.find((p) => p.id === patch.patternId);
    if (cur && Array.isArray(cur.level) && cur.level.length && !cur.level.includes(patch.level)) {
      const rec = recommendCombatPattern(patch.daysPerWeek, 0, patch.level);
      const effectiveDays = rec.sessionsPerRotation;
      const daysNote =
        effectiveDays !== patch.daysPerWeek ? `; частота ${patch.daysPerWeek} → ${effectiveDays}×/нед` : '';
      notes.push(
        `Сплит ${patch.patternId} не для уровня «${READY_LEVEL_LABEL[patch.level]}» → ${rec.id} (${rec.name})${daysNote}`,
      );
      patch.patternId = rec.id;
      patch.daysPerWeek = effectiveDays;
    }
  }
  if (a.fightDate) notes.push('Дата боя учтена движком: тапер и fight-week строятся от даты');
  if (Array.isArray(a.injuries) && a.injuries.length) {
    notes.push('Травмы передаются в гейты движка: исключение/щадящий режим упражнений');
  }
  if (typeof a.age === 'number' && a.age > 0 && a.age < 16) {
    notes.push(
      'Подростковый гейт движка: без взрослых схем сгонки/жёстких манипуляций; действуют возрастные ограничения',
    );
  }
  if (a.sex === 'female') notes.push('Женские заметки/модуляции движка (цикл, сгонка) учтутся автоматически');
  if (a.travelMode === 'hotel') notes.push('Режим отеля: пул упражнений поездки и объём ×0.9 (правило движка)');
  if (a.equipmentInventory) notes.push('Инвентарь зала передан в движок: шаг веса снарядов будет учтён');
  if (!notes.length) notes.push('Совпадение с параметрами шаблона — изменений под атлета нет');

  return {
    mode,
    patch: { ...patch, sourceTemplate: { id: programId, mode, notes: [...notes] } },
    notes,
  };
}

const FAITHFUL_DEFAULT_NOTE = 'Параметры шаблона без изменений — сборка движком 1-в-1';
const ADAPTED_NO_CHANGE_NOTE = 'Совпадение с параметрами шаблона — изменений под атлета нет';

function adaptationNotes(notes: string[]): string {
  const meaningful = notes.filter((n) => n !== FAITHFUL_DEFAULT_NOTE && n !== ADAPTED_NO_CHANGE_NOTE);
  return meaningful.length ? meaningful.join(' · ') : '—';
}

/**
 * C-P1-1: честное сравнение «шаблон 1-в-1» vs «адаптация под атлета» по
 * параметрам патча и заметкам. Служебные строки режима («без изменений»)
 * не считаются адаптацией — иначе неизменённый шаблон выглядел бы изменённым.
 */
export function diffCombatReadyProgram(
  programId: string,
  athlete: CombatReadyAdaptationAthlete = {},
): CombatReadyDiffRow[] | null {
  const faithful = applyCombatReadyProgram(programId, athlete, 'faithful');
  const adapted = applyCombatReadyProgram(programId, athlete, 'adapted');
  if (!faithful || !adapted) return null;
  const patternName = (id: string) => COMBAT_PATTERNS.find((p) => p.id === id)?.name || id;
  const rows: CombatReadyDiffRow[] = [
    {
      label: 'Дисциплина',
      template: READY_DISC_LABEL[faithful.patch.discipline] || faithful.patch.discipline,
      adapted: READY_DISC_LABEL[adapted.patch.discipline] || adapted.patch.discipline,
      changed: faithful.patch.discipline !== adapted.patch.discipline,
    },
    {
      label: 'Цель',
      template: READY_GOAL_LABEL[faithful.patch.goal] || faithful.patch.goal,
      adapted: READY_GOAL_LABEL[adapted.patch.goal] || adapted.patch.goal,
      changed: faithful.patch.goal !== adapted.patch.goal,
    },
    {
      label: 'Уровень',
      template: READY_LEVEL_LABEL[faithful.patch.level] || faithful.patch.level,
      adapted: READY_LEVEL_LABEL[adapted.patch.level] || adapted.patch.level,
      changed: faithful.patch.level !== adapted.patch.level,
    },
    {
      label: 'Недель',
      template: String(faithful.patch.weeks),
      adapted: String(adapted.patch.weeks),
      changed: faithful.patch.weeks !== adapted.patch.weeks,
    },
    {
      label: 'Дней в неделю',
      template: `${faithful.patch.daysPerWeek}×`,
      adapted: `${adapted.patch.daysPerWeek}×`,
      changed: faithful.patch.daysPerWeek !== adapted.patch.daysPerWeek,
    },
    {
      label: 'Сплит',
      template: `${patternName(faithful.patch.patternId)} (${faithful.patch.patternId})`,
      adapted: `${patternName(adapted.patch.patternId)} (${adapted.patch.patternId})`,
      changed: faithful.patch.patternId !== adapted.patch.patternId,
    },
    {
      label: 'Периодизация',
      template: MODEL_LABEL[faithful.patch.periodizationModel] || faithful.patch.periodizationModel,
      adapted: MODEL_LABEL[adapted.patch.periodizationModel] || adapted.patch.periodizationModel,
      changed: faithful.patch.periodizationModel !== adapted.patch.periodizationModel,
    },
    {
      label: 'Заметки',
      template: adaptationNotes(faithful.notes),
      adapted: adaptationNotes(adapted.notes),
      changed: adaptationNotes(faithful.notes) !== adaptationNotes(adapted.notes),
    },
  ];
  return rows;
}

export function validateCombatReadyPrograms(): string[] {
  const errs: string[] = [];
  if (COMBAT_READY_PROGRAMS.length !== COMBAT_CYCLE_LIBRARY.length) {
    errs.push(`Карточек ${COMBAT_READY_PROGRAMS.length}, шаблонов ${COMBAT_CYCLE_LIBRARY.length}`);
  }
  const seen = new Set<string>();
  for (const p of COMBAT_READY_PROGRAMS) {
    if (seen.has(p.id)) errs.push(`${p.id}: дубль id`);
    seen.add(p.id);
    if (!p.name || !p.author) errs.push(`${p.id}: пустое имя/автор`);
    if (!COMBAT_PATTERNS.some((x) => x.id === p.patternId)) errs.push(`${p.id}: нет сплита ${p.patternId}`);
    if (!p.phases.length) errs.push(`${p.id}: нет фаз`);
    if (p.phases.length) {
      const first = p.phases[0].weeks.split('–')[0];
      const lastPh = p.phases[p.phases.length - 1];
      const last = lastPh.weeks.split('–').pop();
      if (first !== '1' || last !== String(p.weeks)) errs.push(`${p.id}: фазы не покрывают 1..${p.weeks}`);
    }
    for (const field of ['blurb', 'schedulePreview', 'whoFor', 'equipmentNote', 'sourceNote'] as const) {
      if (/undefined|null|NaN|\[object Object\]/i.test(String(p[field] || '')))
        errs.push(`${p.id}: ${field} содержит мусор`);
    }
    if (p.weeks < 2 || p.weeks > 12) errs.push(`${p.id}: недели вне 2–12`);
    if (![2, 3, 4].includes(p.daysPerWeek)) errs.push(`${p.id}: дни ${p.daysPerWeek}`);
    if (!Array.isArray(p.weeksPreview) || p.weeksPreview.length !== p.weeks) {
      errs.push(`${p.id}: weeksPreview не покрывает 1..${p.weeks}`);
    } else {
      for (let i = 0; i < p.weeksPreview.length; i++) {
        const wp = p.weeksPreview[i];
        if (!wp || wp.week !== i + 1) {
          errs.push(`${p.id}: weeksPreview неделя ${i + 1} отсутствует/не по порядку`);
          continue;
        }
        if (!wp.phase || !wp.phaseLabel) errs.push(`${p.id}: неделя ${wp.week} без фазы`);
        if (!Array.isArray(wp.sessions) || wp.sessions.length === 0) {
          errs.push(`${p.id}: неделя ${wp.week} без тренировочных слотов`);
        } else {
          for (const s of wp.sessions) {
            if (!s || !s.tag || !s.label || !s.character) {
              errs.push(`${p.id}: неделя ${wp.week} слот с пустыми полями`);
              continue;
            }
            for (const field of ['tag', 'label', 'character'] as const) {
              if (/undefined|null|NaN|\[object Object\]/i.test(String(s[field] || '')))
                errs.push(`${p.id}: неделя ${wp.week} слот.${field} содержит мусор`);
            }
          }
        }
        for (const field of ['phase', 'phaseLabel'] as const) {
          if (/undefined|null|NaN|\[object Object\]/i.test(String(wp[field] || '')))
            errs.push(`${p.id}: неделя ${wp.week} ${field} содержит мусор`);
        }
      }
    }
  }
  return errs;
}
