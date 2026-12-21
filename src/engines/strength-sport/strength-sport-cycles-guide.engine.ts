/**
 * strength-sport-cycles-guide.engine.ts — справочник-гид по всем циклам
 * ТА/силового экстрима (`src/data/ss-cycles`): сравнение параметров, происхождение
 * и выбор по режиму/уровню/периоду/неделям/оборудованию.
 *
 * Чистый движок: без DOM/storage/RNG, не мутирует `SS_CYCLES` и его `meta`.
 * Все поля записи берутся из `meta` цикла; происхождение (`sourceLine`/
 * `sourceStatus`) — из статической карты, снятой с шапок файлов `ss-*.ts`
 * (циклы с «Источник:» в шапке → explicit; без строки → not_stated).
 * Авторы/ссылки/PMID не выдумываются: переносится только то, что есть в шапке.
 *
 * Смысл `needsSpecialty`: true — нужны спец-снаряды (без них фолбэк с бейджем);
 * `bulgarian`: true — daily-max протокол (гейт согласия/уровня в селекторе);
 * `tmFactor`: доля training max (например 0.9 = 90% ПМ).
 */
import { SS_CYCLES } from './strength-sport-registry';
import type { SSCycleTemplate } from './strength-sport-registry';

export type CyclesGuideMode = 'weightlifting' | 'strongman' | 'hybrid';
export type CyclesGuideSourceStatus = 'explicit' | 'not_stated';

export interface CyclesGuideEntry {
  id: string;
  title: string;
  mode: CyclesGuideMode;
  modeLabel: string;
  weeks: number;
  sessionsPerWeek: number;
  sessionsPerWeekMax?: number;
  levels: string[];
  levelsRu: string[];
  period: string;
  periodRu: string;
  equipment: string[];
  tags: string[];
  needsSpecialty: boolean;
  bulgarian: boolean;
  tmFactor?: number;
  description: string;
  howItWorks: string;
  conditions: string[];
  phasesCount: number;
  deloadWeeks: number[];
  taperWeeks: number[];
  mockWeeks: number[];
  sourceLine: string;
  sourceStatus: CyclesGuideSourceStatus;
}

export const CYCLES_GUIDE_MODE_LABEL_RU: Record<CyclesGuideMode, string> = {
  weightlifting: 'ТА',
  strongman: 'Стронг',
  hybrid: 'Гибрид',
};

export const CYCLES_GUIDE_LEVEL_LABEL_RU: Record<string, string> = {
  beginner: 'Новичок',
  intermediate: 'Средний',
  advanced: 'Продвинутый',
  enhanced: 'На курсе',
};

export const CYCLES_GUIDE_PERIOD_LABEL_RU: Record<string, string> = {
  base: 'База',
  build: 'Напор',
  peak: 'Пик',
  mixed: 'Смешанный',
};

export const CYCLES_GUIDE_EQUIPMENT_LABEL_RU: Record<string, string> = {
  barbell: 'Штанга',
  dumbbell: 'Гантели',
  log: 'Лог',
  yoke: 'Йок',
  farmers: 'Фермер',
  stone: 'Камни',
  sandbag: 'Мешок',
  keg: 'Бочка',
  tire: 'Покрышка',
  sled: 'Сани',
  frame: 'Рама',
};

export const CYCLES_GUIDE_NOT_STATED_SOURCE =
  'Источник не указан в карточке цикла — открытый шаблон/методика приложения';

export const CYCLES_GUIDE_DISCLAIMER =
  'Источник — из шапки файла цикла; если не указан — методика приложения/открытый шаблон; не индивидуальная программа и не гарантия результата; выбор — через ранжирование в конструкторе.';

export interface CyclesGuideSourceInfo {
  sourceStatus: CyclesGuideSourceStatus;
  sourceLine: string;
}

const EXPLICIT_PREFIX = 'Источник (из шапки файла цикла): ';

/**
 * Карта происхождения для всех циклов. Тексты после EXPLICIT_PREFIX —
 * дословные хвосты строк «Источник: …» из шапок файлов `src/data/ss-cycles/ss-*.ts`.
 * Циклы без строки «Источник:» — not_stated и честная пометка.
 */
export const CYCLES_GUIDE_SOURCE_MAP: Record<string, CyclesGuideSourceInfo> = {
  // ─── ТА (14) ───
  'ss-ta-general-8': {
    sourceStatus: 'explicit',
    sourceLine: `${EXPLICIT_PREFIX}открытый интернет-цикл ТА (Catalyst-style general 8-week).`,
  },
  'ss-ta-soviet-8': {
    sourceStatus: 'explicit',
    sourceLine: `${EXPLICIT_PREFIX}открытый интернет-документ «Soviet 8-week weightlifting program».`,
  },
  'ss-ta-bulgarian': {
    sourceStatus: 'explicit',
    sourceLine: `${EXPLICIT_PREFIX}открытые описания болгарской методики (Torokhtiy-гид и др.).`,
  },
  'ss-ta-complete-12': {
    sourceStatus: 'explicit',
    sourceLine: `${EXPLICIT_PREFIX}открытый интернет-цикл ТА (12-week complete cycle).`,
  },
  'ss-ta-gpp-8': {
    sourceStatus: 'explicit',
    sourceLine: `${EXPLICIT_PREFIX}открытые GPP/off-season блоки ТА.`,
  },
  'ss-ta-technique-6': {
    sourceStatus: 'explicit',
    sourceLine: `${EXPLICIT_PREFIX}открытые вводные программы ТА (Catalyst/техника-блок).`,
  },
  'ss-ta-strength-8': {
    sourceStatus: 'explicit',
    sourceLine: `${EXPLICIT_PREFIX}открытые силовые блоки ТА (strength base).`,
  },
  'ss-ta-squat-spec-6': {
    sourceStatus: 'explicit',
    sourceLine: `${EXPLICIT_PREFIX}открытые блоки специализации приседа ТА.`,
  },
  'ss-ta-masters-8': {
    sourceStatus: 'explicit',
    sourceLine: `${EXPLICIT_PREFIX}открытые masters-программы ТА.`,
  },
  'ss-ta-russian-12': {
    sourceStatus: 'explicit',
    sourceLine: `${EXPLICIT_PREFIX}открытые русские/советские 12-недельные циклы ТА.`,
  },
  'ss-ta-comp-12': {
    sourceStatus: 'explicit',
    sourceLine: `${EXPLICIT_PREFIX}открытые циклы ТА.`,
  },
  'ss-ta-peak-4': {
    sourceStatus: 'not_stated',
    sourceLine: CYCLES_GUIDE_NOT_STATED_SOURCE,
  },
  'ss-ta-base-6': {
    sourceStatus: 'not_stated',
    sourceLine: CYCLES_GUIDE_NOT_STATED_SOURCE,
  },
  'ss-ta-taper-2': {
    sourceStatus: 'explicit',
    sourceLine: `${EXPLICIT_PREFIX}открытые тейпер-протоколы ТА (2-недельный острый тейпер).`,
  },
  // ─── Стронг (14) ───
  'ss-sm-start-12': {
    sourceStatus: 'explicit',
    sourceLine: `${EXPLICIT_PREFIX}открытый интернет-цикл (beginner strongman 12-week, 3 фазы).`,
  },
  'ss-sm-trio-12': {
    sourceStatus: 'explicit',
    sourceLine: `${EXPLICIT_PREFIX}открытый интернет-гайд 12-week strongman (3-day trio).`,
  },
  'ss-sm-531-4': {
    sourceStatus: 'explicit',
    sourceLine: `${EXPLICIT_PREFIX}открытые материалы 5/3/1 for Strongman.`,
  },
  'ss-sm-cube-12': {
    sourceStatus: 'explicit',
    sourceLine: `${EXPLICIT_PREFIX}открытые материалы Cube Method for Strongman.`,
  },
  'ss-sm-base-12': {
    sourceStatus: 'explicit',
    sourceLine: `${EXPLICIT_PREFIX}открытая 12-week beginner strongman program (Scribd).`,
  },
  'ss-sm-beginner-8': {
    sourceStatus: 'explicit',
    sourceLine: `${EXPLICIT_PREFIX}открытые вводные программы стронгмена.`,
  },
  'ss-sm-gpp-10': {
    sourceStatus: 'explicit',
    sourceLine: `${EXPLICIT_PREFIX}открытые GPP/off-season блоки стронгмена.`,
  },
  'ss-sm-static-12': {
    sourceStatus: 'explicit',
    sourceLine: `${EXPLICIT_PREFIX}открытые статические блоки стронгмена (static strength).`,
  },
  'ss-sm-moving-8': {
    sourceStatus: 'explicit',
    sourceLine: `${EXPLICIT_PREFIX}открытые блоки moving events стронгмена.`,
  },
  'ss-sm-loading-6': {
    sourceStatus: 'explicit',
    sourceLine: `${EXPLICIT_PREFIX}открытые блоки loading events (stones/bags/kegs).`,
  },
  'ss-sm-peak-8': {
    sourceStatus: 'explicit',
    sourceLine: `${EXPLICIT_PREFIX}открытые пиковые блоки стронгмена (event peaking).`,
  },
  'ss-sm-press-6': {
    sourceStatus: 'not_stated',
    sourceLine: CYCLES_GUIDE_NOT_STATED_SOURCE,
  },
  'ss-sm-peak-4': {
    sourceStatus: 'not_stated',
    sourceLine: CYCLES_GUIDE_NOT_STATED_SOURCE,
  },
  'ss-sm-taper-2': {
    sourceStatus: 'explicit',
    sourceLine: `${EXPLICIT_PREFIX}открытые тейпер-протоколы стронгмена (Winwood 2014/Sports Med 2026).`,
  },
  // ─── Гибрид (4) ───
  'ss-hb-base-10': {
    sourceStatus: 'explicit',
    sourceLine: `${EXPLICIT_PREFIX}открытые гибридные (штанга + силовой экстрим) блоки.`,
  },
  'ss-hb-peak-6': {
    sourceStatus: 'explicit',
    sourceLine: `${EXPLICIT_PREFIX}открытые гибридные пиковые блоки.`,
  },
  'ss-hb-mix-8': {
    sourceStatus: 'not_stated',
    sourceLine: CYCLES_GUIDE_NOT_STATED_SOURCE,
  },
  'ss-hb-transit-2': {
    sourceStatus: 'not_stated',
    sourceLine: CYCLES_GUIDE_NOT_STATED_SOURCE,
  },
  // ─── W2C / PAR-1: новые циклы (+15) — без выдуманного источника ───
  'ss-ta-tech-start-4': {
    sourceStatus: 'not_stated',
    sourceLine: CYCLES_GUIDE_NOT_STATED_SOURCE,
  },
  'ss-ta-strength-4d-6': {
    sourceStatus: 'not_stated',
    sourceLine: CYCLES_GUIDE_NOT_STATED_SOURCE,
  },
  'ss-ta-peak-5d-4': {
    sourceStatus: 'not_stated',
    sourceLine: CYCLES_GUIDE_NOT_STATED_SOURCE,
  },
  'ss-ta-female-base-6': {
    sourceStatus: 'not_stated',
    sourceLine: CYCLES_GUIDE_NOT_STATED_SOURCE,
  },
  'ss-ta-masters-3d-8': {
    sourceStatus: 'not_stated',
    sourceLine: CYCLES_GUIDE_NOT_STATED_SOURCE,
  },
  'ss-sm-start-3d-6': {
    sourceStatus: 'not_stated',
    sourceLine: CYCLES_GUIDE_NOT_STATED_SOURCE,
  },
  'ss-sm-static-4d-8': {
    sourceStatus: 'not_stated',
    sourceLine: CYCLES_GUIDE_NOT_STATED_SOURCE,
  },
  'ss-sm-moving-5d-8': {
    sourceStatus: 'not_stated',
    sourceLine: CYCLES_GUIDE_NOT_STATED_SOURCE,
  },
  'ss-sm-peak-5': {
    sourceStatus: 'not_stated',
    sourceLine: CYCLES_GUIDE_NOT_STATED_SOURCE,
  },
  'ss-sm-cond-4d-6': {
    sourceStatus: 'not_stated',
    sourceLine: CYCLES_GUIDE_NOT_STATED_SOURCE,
  },
  'ss-hb-start-3d-4': {
    sourceStatus: 'not_stated',
    sourceLine: CYCLES_GUIDE_NOT_STATED_SOURCE,
  },
  'ss-hb-strength-4d-8': {
    sourceStatus: 'not_stated',
    sourceLine: CYCLES_GUIDE_NOT_STATED_SOURCE,
  },
  'ss-hb-power-5d-8': {
    sourceStatus: 'not_stated',
    sourceLine: CYCLES_GUIDE_NOT_STATED_SOURCE,
  },
  'ss-hb-peak-3d-5': {
    sourceStatus: 'not_stated',
    sourceLine: CYCLES_GUIDE_NOT_STATED_SOURCE,
  },
  'ss-hb-tech-4d-6': {
    sourceStatus: 'not_stated',
    sourceLine: CYCLES_GUIDE_NOT_STATED_SOURCE,
  },
};

function levelLabelRu(level: string): string {
  return CYCLES_GUIDE_LEVEL_LABEL_RU[level] ?? level;
}

function periodLabelRu(period: string): string {
  return CYCLES_GUIDE_PERIOD_LABEL_RU[period] ?? period;
}

export function cyclesGuideEquipmentLabelRu(equipment: string): string {
  return CYCLES_GUIDE_EQUIPMENT_LABEL_RU[equipment] ?? equipment;
}

function buildEntry(cycle: SSCycleTemplate): CyclesGuideEntry {
  const m = cycle.meta;
  const levels = [...(m.level ?? [])];
  const equipment = [...(m.equipment ?? [])];
  const source = CYCLES_GUIDE_SOURCE_MAP[m.id] ?? {
    sourceStatus: 'not_stated' as const,
    sourceLine: CYCLES_GUIDE_NOT_STATED_SOURCE,
  };
  const entry: CyclesGuideEntry = {
    id: m.id,
    title: m.title,
    mode: m.mode,
    modeLabel: CYCLES_GUIDE_MODE_LABEL_RU[m.mode] ?? m.mode,
    weeks: m.weeks,
    sessionsPerWeek: m.sessionsPerWeek,
    levels,
    levelsRu: levels.map(levelLabelRu),
    period: m.period,
    periodRu: periodLabelRu(m.period),
    equipment,
    tags: [...(m.tags ?? [])],
    needsSpecialty: !!m.needsSpecialty,
    bulgarian: !!m.bulgarian,
    description: m.description ?? '',
    howItWorks: m.howItWorks ?? '',
    conditions: [...(m.conditions ?? [])],
    phasesCount: Array.isArray(m.phases) ? m.phases.length : 0,
    deloadWeeks: [...(m.deloadWeeks ?? [])],
    taperWeeks: [...(m.taperWeeks ?? [])],
    mockWeeks: [...(m.mockWeeks ?? [])],
    sourceLine: source.sourceLine,
    sourceStatus: source.sourceStatus,
  };
  if (typeof m.sessionsPerWeekMax === 'number') entry.sessionsPerWeekMax = m.sessionsPerWeekMax;
  if (typeof m.tmFactor === 'number') entry.tmFactor = m.tmFactor;
  return entry;
}

/** Все записи гида в порядке `SS_CYCLES`; новые массивы, без ссылок на meta-массивы. */
export const CYCLES_GUIDE: CyclesGuideEntry[] = SS_CYCLES.map(buildEntry);

function cloneEntry(entry: CyclesGuideEntry): CyclesGuideEntry {
  return {
    ...entry,
    levels: [...entry.levels],
    levelsRu: [...entry.levelsRu],
    equipment: [...entry.equipment],
    tags: [...entry.tags],
    conditions: [...entry.conditions],
    deloadWeeks: [...entry.deloadWeeks],
    taperWeeks: [...entry.taperWeeks],
    mockWeeks: [...entry.mockWeeks],
  };
}

/** Запись гида по id цикла (глубокая копия массивов); неизвестный id → undefined. */
export function getCyclesGuide(id: string): CyclesGuideEntry | undefined {
  const hit = CYCLES_GUIDE.find((entry) => entry.id === id);
  return hit ? cloneEntry(hit) : undefined;
}

/** id всех записей в порядке `SS_CYCLES`. */
export function listCyclesGuideIds(): string[] {
  return CYCLES_GUIDE.map((entry) => entry.id);
}

export interface CyclesGuideFilterInput {
  mode?: CyclesGuideMode;
  level?: string;
  period?: string;
  /** Максимум недель: `entry.weeks <= maxWeeks` (нечисло/NaN игнорируется). */
  maxWeeks?: number;
  /**
   * Доступное оборудование. Контракт: доступное ⊇ требуемого — цикл проходит,
   * если все его `equipment` входят в переданный набор (case-insensitive).
   * Пустой набор = фильтр не применяется.
   */
  equipment?: string | string[];
  /**
   * Поиск: case-insensitive, ё→е; несколько слов через пробел — AND
   * (каждое слово должно встретиться хотя бы в одном из полей:
   * title, description, howItWorks, conditions, tags, sourceLine, id).
   */
  query?: string;
}

function normalizeText(value: unknown): string {
  return typeof value === 'string' ? value.toLowerCase().replace(/ё/g, 'е').trim() : '';
}

/**
 * Детерминированная фильтрация гида (порядок `CYCLES_GUIDE`, без мутаций).
 * Пустой фильтр / пустой объект → все записи гида.
 */
export function filterCyclesGuide(input: CyclesGuideFilterInput = {}): CyclesGuideEntry[] {
  const mode = input.mode;
  const level = typeof input.level === 'string' && input.level ? input.level : undefined;
  const period = typeof input.period === 'string' && input.period ? input.period : undefined;
  const maxWeeks = typeof input.maxWeeks === 'number' && Number.isFinite(input.maxWeeks) ? input.maxWeeks : undefined;
  const equipmentRaw =
    input.equipment == null ? [] : Array.isArray(input.equipment) ? input.equipment : [input.equipment];
  const availableEquipment = new Set(equipmentRaw.map((v) => normalizeText(v)).filter(Boolean));
  const queryTokens = normalizeText(input.query).split(/\s+/).filter(Boolean);

  return CYCLES_GUIDE.filter((entry) => {
    if (mode && entry.mode !== mode) return false;
    if (level && !entry.levels.includes(level)) return false;
    if (period && entry.period !== period) return false;
    if (maxWeeks !== undefined && entry.weeks > maxWeeks) return false;
    if (availableEquipment.size > 0 && !entry.equipment.every((eq) => availableEquipment.has(normalizeText(eq)))) {
      return false;
    }
    if (queryTokens.length > 0) {
      const fields = [
        entry.title,
        entry.description,
        entry.howItWorks,
        entry.conditions.join(' '),
        entry.tags.join(' '),
        entry.sourceLine,
        entry.id,
      ].map(normalizeText);
      for (const token of queryTokens) {
        if (!fields.some((field) => field.includes(token))) return false;
      }
    }
    return true;
  });
}

export interface CyclesGuideComparison {
  a: CyclesGuideEntry;
  b: CyclesGuideEntry;
  weeks: { a: number; b: number; delta: number };
  sessionsPerWeek: { a: number; b: number; delta: number };
  levels: { a: string[]; b: string[]; same: boolean; onlyA: string[]; onlyB: string[] };
  period: { a: string; b: string; same: boolean };
  equipment: { a: string[]; b: string[]; same: boolean; onlyA: string[]; onlyB: string[] };
  deloadWeeks: { a: number[]; b: number[]; same: boolean };
  taperWeeks: { a: number[]; b: number[]; same: boolean };
  phasesCount: { a: number; b: number; delta: number };
}

function sameStringSet(a: string[], b: string[]): boolean {
  const onlyA = a.filter((x) => !b.includes(x));
  const onlyB = b.filter((x) => !a.includes(x));
  return onlyA.length === 0 && onlyB.length === 0;
}

function sameNumberSet(a: number[], b: number[]): boolean {
  const normA = [...a].sort((x, y) => x - y);
  const normB = [...b].sort((x, y) => x - y);
  return normA.length === normB.length && normA.every((v, i) => v === normB[i]);
}

/**
 * Сравнение параметров двух циклов (только факты meta, без «лучше/хуже»).
 * Неизвестный id → null; массивы в результате — копии (мутация результата
 * не меняет `CYCLES_GUIDE`). `delta = b − a` для числовых полей.
 */
export function compareCyclesGuide(aId: string, bId: string): CyclesGuideComparison | null {
  const a = getCyclesGuide(aId);
  const b = getCyclesGuide(bId);
  if (!a || !b) return null;

  const levelsOnlyA = a.levels.filter((l) => !b.levels.includes(l));
  const levelsOnlyB = b.levels.filter((l) => !a.levels.includes(l));
  const equipmentOnlyA = a.equipment.filter((e) => !b.equipment.includes(e));
  const equipmentOnlyB = b.equipment.filter((e) => !a.equipment.includes(e));

  return {
    a,
    b,
    weeks: { a: a.weeks, b: b.weeks, delta: b.weeks - a.weeks },
    sessionsPerWeek: {
      a: a.sessionsPerWeek,
      b: b.sessionsPerWeek,
      delta: b.sessionsPerWeek - a.sessionsPerWeek,
    },
    levels: {
      a: [...a.levels],
      b: [...b.levels],
      same: sameStringSet(a.levels, b.levels),
      onlyA: levelsOnlyA,
      onlyB: levelsOnlyB,
    },
    period: { a: a.period, b: b.period, same: a.period === b.period },
    equipment: {
      a: [...a.equipment],
      b: [...b.equipment],
      same: sameStringSet(a.equipment, b.equipment),
      onlyA: equipmentOnlyA,
      onlyB: equipmentOnlyB,
    },
    deloadWeeks: { a: [...a.deloadWeeks], b: [...b.deloadWeeks], same: sameNumberSet(a.deloadWeeks, b.deloadWeeks) },
    taperWeeks: { a: [...a.taperWeeks], b: [...b.taperWeeks], same: sameNumberSet(a.taperWeeks, b.taperWeeks) },
    phasesCount: { a: a.phasesCount, b: b.phasesCount, delta: b.phasesCount - a.phasesCount },
  };
}

export interface CyclesGuideSummary {
  total: number;
  byMode: { weightlifting: number; strongman: number; hybrid: number };
  totalWeeks: number;
}

/** Сводка по гиду: всего / по режимам / сумма недель (считается из `CYCLES_GUIDE`). */
export function cyclesGuideSummary(): CyclesGuideSummary {
  const byMode = { weightlifting: 0, strongman: 0, hybrid: 0 };
  let totalWeeks = 0;
  for (const entry of CYCLES_GUIDE) {
    byMode[entry.mode] += 1;
    totalWeeks += entry.weeks;
  }
  return { total: CYCLES_GUIDE.length, byMode, totalWeeks };
}

function sessionsText(sessionsPerWeek: number, sessionsPerWeekMax?: number): string {
  return sessionsPerWeekMax != null && sessionsPerWeekMax !== sessionsPerWeek
    ? `${sessionsPerWeek}→${sessionsPerWeekMax} д/нед`
    : `${sessionsPerWeek} д/нед`;
}

function weeksListText(weeks: number[]): string {
  return weeks.length > 0 ? weeks.join(', ') : '—';
}

function equipmentText(entry: CyclesGuideEntry): string {
  return entry.equipment.length > 0 ? entry.equipment.map(cyclesGuideEquipmentLabelRu).join(', ') : '—';
}

function featuresText(entry: CyclesGuideEntry): string {
  const parts: string[] = [];
  if (entry.needsSpecialty) parts.push('нужны спец-снаряды');
  if (entry.bulgarian) parts.push('болгарский daily-max');
  if (entry.tmFactor != null) parts.push(`TM ${Math.round(entry.tmFactor * 100)}%`);
  return parts.length > 0 ? parts.join('; ') : 'без особых флагов';
}

/** Текст записи для копирования/печати с честной оговоркой о происхождении и границах. */
export function formatCyclesGuideText(entry: CyclesGuideEntry): string {
  return [
    `${entry.title} [${entry.id}]`,
    `Режим: ${entry.modeLabel} · период: ${entry.periodRu}`,
    `Длительность: ${entry.weeks} нед · ${sessionsText(entry.sessionsPerWeek, entry.sessionsPerWeekMax)}`,
    `Уровни: ${entry.levelsRu.join(', ') || '—'}`,
    `Оборудование: ${equipmentText(entry)}`,
    `Особенности: ${featuresText(entry)}`,
    `Фазы: ${entry.phasesCount} · делоды: ${weeksListText(entry.deloadWeeks)} · тейпер: ${weeksListText(entry.taperWeeks)} · mock: ${weeksListText(entry.mockWeeks)}`,
    `Описание: ${entry.description}`,
    `Как работает: ${entry.howItWorks}`,
    `Условия: ${entry.conditions.length > 0 ? entry.conditions.join('; ') : '—'}`,
    `Теги: ${entry.tags.length > 0 ? entry.tags.join(', ') : '—'}`,
    entry.sourceLine,
    CYCLES_GUIDE_DISCLAIMER,
  ].join('\n');
}
