/**
 * manual-plan-params.ts — общие правила параметров сборки ручного планировщика
 * (паритет с ББ-авто): дни гибрида, совместимость сплит-паттерна с днями/уровнем.
 */
import { SPLIT_PATTERNS, type SplitPattern } from '../../../engines/bb/bb-split-patterns';
import { INTENSITY_TECHNIQUES, type IntensityTechnique } from '../../../engines/bb/bb-autocoach.engine';

const INTENSITY_TECHNIQUE_IDS = Object.keys(INTENSITY_TECHNIQUES) as IntensityTechnique[];

/**
 * Дни гибрида (powerbuilder): ПЛ-дни цикла + отдельные ББ-дни.
 * Одна формула для визарда (превью), авто-заполнения и быстрых шаблонов.
 */
export function hybridDaySplit(days: number): { plDays: number; bbDays: number } {
  const d = Math.max(2, Math.min(6, Math.round(days) || 4));
  const plDays = Math.max(2, Math.min(4, d));
  const bbDays = Math.max(1, d - 2);
  return { plDays, bbDays };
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
