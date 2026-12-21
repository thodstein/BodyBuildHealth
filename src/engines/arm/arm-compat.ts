/**
 * arm-compat.ts — ARM-R18: ★-совместимость и quick-start вход ARM-планировщика.
 * Оценивает готовые программы/пресеты по профилю атлета и собирает вход Fast-режима.
 */
import type { ArmBuilderInput, ArmGoal, ArmTechnique } from './arm-types';
import { armModeDefaults } from './arm-input-contract';

export interface ArmCompatProfile {
  discipline?: string;
  goal?: string;
  level?: string;
  technique?: string;
  weeks?: number;
  daysPerWeek?: number;
  equipment?: string[];
  gymProfileId?: 'full_gym' | 'home_minimal' | 'travel';
  injuries?: string[];
  weakPoints?: string[];
  sex?: 'male' | 'female';
  ageYears?: number;
}

export interface ArmCompatTarget {
  id: string;
  title?: string;
  discipline?: string;
  kind?: string;
  weeks?: number;
  daysPerWeek?: number;
  days?: number;
  level?: string | string[];
  goals?: string[];
  goal?: string;
  techniques?: string[];
  technique?: string;
  tags?: string[];
  equipmentProfiles?: string[];
}

const norm = (x: unknown) =>
  String(x ?? '')
    .trim()
    .toLowerCase();

/** 0..100: чем выше, тем лучше совпадение (детерминированно, без случайности). */
export function armCompatScore(
  target: ArmCompatTarget,
  profile: ArmCompatProfile,
): { score: number; reasons: string[] } {
  let score = 50;
  const reasons: string[] = [];
  const pDisc = norm(profile.discipline);
  const tDisc = norm(target.discipline);
  if (pDisc && tDisc) {
    if (tDisc === pDisc || tDisc === 'both' || tDisc === 'hybrid') {
      score += 8;
      reasons.push(`дисциплина ${tDisc}`);
    } else score -= 18;
  }
  const pLevel = norm(profile.level);
  const lv = Array.isArray(target.level) ? target.level.map(norm) : [norm(target.level)];
  if (pLevel && lv.some((x) => x && x !== 'any')) {
    if (lv.includes(pLevel) || lv.includes('any')) {
      score += 10;
      reasons.push(`уровень ${pLevel}`);
    } else if (lv.includes('beginner') && pLevel === 'intermediate') score += 2;
    else score -= 6;
  }
  const pGoal = norm(profile.goal);
  const goals = (target.goals || (target.goal ? [target.goal] : [])).map(norm);
  if (pGoal && goals.length) {
    if (goals.includes(pGoal)) {
      score += 12;
      reasons.push(`цель ${pGoal}`);
    } else score -= 8;
  }
  const pTech = norm(profile.technique);
  const techs = (target.techniques || (target.technique ? [target.technique] : [])).map(norm);
  if (pTech && techs.length) {
    if (techs.includes(pTech) || techs.includes('balanced')) {
      score += 8;
      reasons.push(`стиль ${pTech}`);
    } else score -= 5;
  }
  const pWeeks = Number(profile.weeks);
  const tWeeks = Number(target.weeks);
  if (Number.isFinite(pWeeks) && pWeeks > 0 && Number.isFinite(tWeeks) && tWeeks > 0) {
    const diff = Math.abs(pWeeks - tWeeks);
    score += Math.max(-12, 10 - diff * 2);
    if (diff === 0) reasons.push(`длина ${tWeeks} нед`);
  }
  const pDays = Number(profile.daysPerWeek);
  const tDays = Number(target.daysPerWeek ?? target.days);
  if (Number.isFinite(pDays) && pDays > 0 && Number.isFinite(tDays) && tDays > 0) {
    if (pDays === tDays) {
      score += 8;
      reasons.push(`${tDays} дн/нед`);
    } else score -= Math.min(10, Math.abs(pDays - tDays) * 3);
  }
  const tags = (target.tags || []).map(norm);
  if (profile.gymProfileId && target.equipmentProfiles?.some((x) => norm(x) === norm(profile.gymProfileId))) {
    score += 6;
    reasons.push(`оборудование ${profile.gymProfileId}`);
  }
  if (profile.injuries?.length && tags.some((t) => /возврат|травм|injury/.test(t))) {
    score += 4;
    reasons.push('возврат/травмы учтены');
  }
  if (profile.sex === 'female' && tags.includes('женский')) {
    score += 5;
    reasons.push('женский');
  }
  if (Number(profile.ageYears) >= 40 && tags.some((t) => t === '40+' || t === 'masters')) {
    score += 5;
    reasons.push('40+');
  }
  return { score: Math.max(0, Math.min(100, Math.round(score))), reasons };
}

/** Топ рекомендаций (★) из переданного списка (готовые программы/пресеты). */
export function recommendArmPrograms<T extends ArmCompatTarget>(
  profile: ArmCompatProfile,
  targets: T[],
  limit = 5,
): Array<T & { compatScore: number; compatReasons: string[] }> {
  return targets
    .map((t) => {
      const c = armCompatScore(t, profile);
      return { ...t, compatScore: c.score, compatReasons: c.reasons };
    })
    .sort((a, b) => b.compatScore - a.compatScore || String(a.id).localeCompare(String(b.id)))
    .slice(0, Math.max(1, limit));
}

/** Быстрый старт: из профиля/ответов Fast-формы собирает ArmBuilderInput. */
export function buildArmQuickStartInput(
  profile: ArmCompatProfile,
  overrides: Partial<ArmBuilderInput> = {},
): ArmBuilderInput {
  const mode = overrides.mode || 'fast';
  const defaults = armModeDefaults(mode);
  const level = overrides.level || profile.level || defaults.level || 'beginner';
  const goal = (overrides.goal || profile.goal || defaults.goal || 'strength') as ArmGoal;
  const technique = (overrides.technique || profile.technique || defaults.technique || 'balanced') as ArmTechnique;
  const weeks = Math.max(1, Math.min(52, Math.round(Number(overrides.weeks || profile.weeks || defaults.weeks || 8))));
  const daysPerWeek = Math.max(
    1,
    Math.min(7, Math.round(Number(overrides.daysPerWeek || profile.daysPerWeek || defaults.daysPerWeek || 3))),
  );
  const gymProfileId = overrides.gymProfileId || profile.gymProfileId || 'full_gym';
  const input: ArmBuilderInput = {
    discipline: (overrides.discipline || profile.discipline || 'armwrestling') as any,
    patternId: overrides.patternId ?? 'auto',
    level,
    goal,
    technique,
    weeks,
    daysPerWeek,
    autoSplit: overrides.autoSplit ?? true,
    gymProfileId,
    ...(profile.equipment ? { equipment: profile.equipment } : {}),
    ...(profile.weakPoints ? { weakPoints: profile.weakPoints } : {}),
    ...(profile.sex ? { sex: profile.sex } : {}),
    ...(profile.ageYears != null ? { ageYears: profile.ageYears } : {}),
    ...overrides,
    mode,
    path: overrides.path || 'data',
    inputVersion: 2,
  };
  return input;
}
