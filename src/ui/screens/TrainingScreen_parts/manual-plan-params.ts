/**
 * manual-plan-params.ts — общие правила параметров сборки ручного планировщика
 * (паритет с ББ-авто): дни гибрида, совместимость сплит-паттерна с днями/уровнем.
 */
import { SPLIT_PATTERNS, type SplitPattern } from '../../../engines/bb/bb-split-patterns';
import { INTENSITY_TECHNIQUES, type IntensityTechnique } from '../../../engines/bb/bb-autocoach.engine';
import type { UserProgram, UserWeek } from '../../../engines/user-program/user-program.types';

const INTENSITY_TECHNIQUE_IDS = Object.keys(INTENSITY_TECHNIQUES) as IntensityTechnique[];

/** Канон тренировочных дней по умолчанию: Пн·Ср·Пт·Вт·Чт·Сб·Вс. */
export const TRAINING_DAY_ORDER = [0, 2, 4, 1, 3, 5, 6] as const;

export function trainingDayForIndex(index: number): number {
  return TRAINING_DAY_ORDER[
    ((index % TRAINING_DAY_ORDER.length) + TRAINING_DAY_ORDER.length) % TRAINING_DAY_ORDER.length
  ];
}

/**
 * Дни гибрида (powerbuilder): ПЛ-дни цикла + отдельные ББ-дни.
 * Одна формула для визарда (превью), авто-заполнения и быстрых шаблонов.
 */
export function hybridDaySplit(days: number): { plDays: number; bbDays: number } {
  const d = Math.max(2, Math.min(6, Math.round(days) || 4));
  const plDays = Math.max(2, Math.min(4, d));
  // Сумма ПЛ- и ББ-дней не должна превышать 7 тренировок в неделю (d=6 давало 4+4=8).
  const bbDays = Math.max(1, Math.min(d - 2, 7 - plDays));
  return { plDays, bbDays };
}

/**
 * Фактическое число ББ-дней hybrid-программы: сессии сохранённой ББ-части
 * (`hybrid.bbWeeks`, максимум по неделям), а при пустых `bbWeeks` —
 * `hybridDaySplit(days).bbDays`. У hybrid `meta.daysPerWeek` — суммарные
 * ПЛ+ББ дни, поэтому как basis сплита/авто-заполнения не годится.
 */
export function hybridBbDays(program: Pick<UserProgram, 'meta' | 'hybrid'>, fallbackDays?: number): number {
  const weeks = Array.isArray(program.hybrid?.bbWeeks) ? program.hybrid.bbWeeks : [];
  let maxSessions = 0;
  for (const week of weeks) {
    const count = Array.isArray(week?.sessions) ? week.sessions.length : 0;
    if (count > maxSessions) maxSessions = count;
  }
  if (maxSessions > 0) return maxSessions;
  const days =
    typeof fallbackDays === 'number' && Number.isFinite(fallbackDays) && fallbackDays > 0
      ? fallbackDays
      : Number(program.meta?.daysPerWeek) || 4;
  return hybridDaySplit(days).bbDays;
}

/** Паттерн сплита с таким id существует и совместим с числом дней (и уровнем, если задан). */
export function isSplitPatternCompatible(
  patternId: string | undefined | null,
  daysPerWeek: number,
  level?: string,
): boolean {
  if (!patternId) return false;
  const p = SPLIT_PATTERNS.find((x) => x.id === patternId);
  if (!p) return false;
  if (p.sessionsPerRotation !== daysPerWeek) return false;
  if (level && Array.isArray(p.level) && p.level.length > 0) {
    const lvl = String(level).toLowerCase();
    const levels = p.level.map((x) => String(x).toLowerCase());
    // enhanced обычно идёт по продвинутой ветке, если паттерн явно не перечисляет его.
    if (levels.includes(lvl)) return true;
    if (lvl === 'enhanced' && (levels.includes('advanced') || levels.includes('enhanced'))) return true;
    return false;
  }
  return true;
}

/** Сплит для сборки: игнорируем id, несовместимый с днями/уровнем (иначе движок молча меняет дни). */
export function resolveSplitPatternForPlan(
  splitPattern: string | undefined | null,
  daysPerWeek: number,
  level?: string,
): string | undefined {
  const id = splitPattern ? String(splitPattern) : '';
  if (!id) return undefined;
  return isSplitPatternCompatible(id, daysPerWeek, level) ? id : undefined;
}

/**
 * Сплит ББ-части hybrid: явный совместимый splitPattern, иначе (когда сплит не
 * выбран) — совместимый паттерн с ровно `bbDays` сессиями, чтобы ББ-билдер не
 * подменил запрошенные дни (для days=2 селектор выбирал 3-дневный сплит).
 * Явный несовместимый паттерн по-прежнему отбрасывается (авто-подбор движка).
 */
export function resolveHybridBbSplitPattern(
  splitPattern: string | undefined | null,
  bbDays: number,
  level?: string,
): string | undefined {
  const raw = splitPattern ? String(splitPattern).trim() : '';
  const explicit = resolveSplitPatternForPlan(raw, bbDays, level);
  if (explicit) return explicit;
  if (raw) return undefined;
  const compat = (SPLIT_PATTERNS as SplitPattern[]).filter(
    (p) =>
      p.direction !== 'strength' && p.sessionsPerRotation === bbDays && isSplitPatternCompatible(p.id, bbDays, level),
  );
  if (compat.length === 0) return undefined;
  // FullBody предпочтителен: день покрывает всё тело (важно при усечении до ББ-дней).
  return (compat.find((p) => /fullbody/i.test(p.id)) ?? compat[0]).id;
}

/**
 * Привести недели ББ-части hybrid к числу ББ-дней: ББ-билдер может вернуть
 * сплит шире запрошенного (для 1 ББ-дня подходящего паттерна нет).
 */
export function fitHybridBbWeeksToDays(weeks: UserWeek[], bbDays: number): UserWeek[] {
  const limit = Math.max(1, Math.min(7, Math.round(bbDays) || 1));
  return weeks.map((week) => {
    const sessions = Array.isArray(week.sessions) ? week.sessions : [];
    return sessions.length > limit ? { ...week, sessions: sessions.slice(0, limit) } : week;
  });
}

/** Whitelist техник интенсивности: только id из канонического реестра движка. */
export function isValidIntensityTechnique(v: unknown): v is IntensityTechnique {
  return typeof v === 'string' && (INTENSITY_TECHNIQUE_IDS as string[]).includes(v);
}

/**
 * Опции селекта «Интенсивность»: '' = «Авто» (движок сам подбирает технику по
 * фазе/уровню). Остальные — канонические техники из INTENSITY_TECHNIQUES.
 * 'none' оставляем как «Без техники»: в движке это явный запрет техник,
 * отличный от авто-режима (undefined).
 */
export function intensityTechniqueOptions(): Array<{ id: string; label: string }> {
  const opts: Array<{ id: string; label: string }> = [{ id: '', label: '🤖 Авто' }];
  for (const id of INTENSITY_TECHNIQUE_IDS) {
    opts.push({ id, label: INTENSITY_TECHNIQUES[id].label });
  }
  return opts;
}

/** Опции селекта сплита: только совместимые с днями (и уровнем) + «Авто». */
export function splitOptionsFor(daysPerWeek: number, level?: string): Array<{ id: string; label: string }> {
  const opts: Array<{ id: string; label: string }> = [{ id: '', label: '🤖 Авто (по цели/уровню/дням)' }];
  for (const p of SPLIT_PATTERNS as SplitPattern[]) {
    if (p.direction === 'strength') continue;
    if (p.sessionsPerRotation !== daysPerWeek) continue;
    if (level && Array.isArray(p.level) && p.level.length > 0) {
      const lvl = String(level).toLowerCase();
      const levels = p.level.map((x) => String(x).toLowerCase());
      if (!levels.includes(lvl) && !(lvl === 'enhanced' && levels.includes('advanced'))) continue;
    }
    opts.push({ id: p.id, label: `${p.name} · ${p.sessionsPerRotation}д/${p.rotationDays}дн` });
  }
  return opts;
}

/**
 * Канонические мышцы-цели специализации ББ (`ProgramMeta.focusGroup`) —
 * ключи из `WEAK_TO_MUSCLE` / `canonicalMuscle` движка (BB-авто читает их же).
 * '' = без фокус-мышцы (движок работает как обычно).
 */
export const FOCUS_GROUP_OPTIONS: ReadonlyArray<{ id: string; label: string }> = [
  { id: '', label: '🤖 Авто (без специализации)' },
  { id: 'chest', label: 'Грудь' },
  { id: 'back', label: 'Спина' },
  { id: 'shoulders', label: 'Плечи' },
  { id: 'biceps', label: 'Бицепс' },
  { id: 'triceps', label: 'Трицепс' },
  { id: 'forearms', label: 'Предплечья' },
  { id: 'quads', label: 'Квадрицепс' },
  { id: 'hamstrings', label: 'Бицепс бедра' },
  { id: 'glutes', label: 'Ягодицы' },
  { id: 'calves', label: 'Икры' },
  { id: 'abs', label: 'Пресс' },
  { id: 'traps', label: 'Трапеции' },
];

const FOCUS_GROUP_IDS = new Set(FOCUS_GROUP_OPTIONS.map((o) => o.id).filter(Boolean));

/** Whitelist канонических focusGroup-мышц ('' и мусор → false). */
export function isValidFocusGroup(v: unknown): v is string {
  return typeof v === 'string' && FOCUS_GROUP_IDS.has(v);
}

/** RU-подпись фокус-мышцы (для сводок/бейджей); неизвестное значение — как есть. */
export function focusGroupLabelRu(v: string): string {
  return FOCUS_GROUP_OPTIONS.find((o) => o.id === v)?.label ?? v;
}

/**
 * Опции селекта «Режим специализации» (булев `ProgramMeta.specializationMode`):
 * '' = выкл (обычный объём), 'on' = вкл (перераспределение объёма на слабые группы
 * профиля; без слабых групп движок считает его no-op — см. resolveSpecialization).
 */
export const SPECIALIZATION_MODE_OPTIONS: ReadonlyArray<{ id: string; label: string }> = [
  { id: '', label: 'Специализация: выкл' },
  { id: 'on', label: 'Специализация: вкл (слабые группы)' },
];
