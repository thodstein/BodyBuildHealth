/**
 * combat-warmup.engine.ts — G5: сессионная разминка единоборств.
 *
 * Разминка — уровень СЕССИИ, а не упражнение плана: она не входит в сеты,
 * сессионный бюджет, объём и не меняет durationMin. Источник пунктов — общий
 * канон `collectGroupPrep` (warmup-day) + русские подписи `warmupLabel`
 * (warmup.engine), поэтому боевой план не заводит второй словарь.
 *
 * Группы боевого каталога мапятся в группы warmup-day: шея готовится как
 * трапеции (`neck→traps`), хват — как предплечья (`grip→forearms`), остальные
 * группы совпадают (`legs`/`arms` — композитные, раскрывает canonicalize).
 *
 * Детерминизм: никаких Date.now()/Math.random() — тот же план даёт тот же блок.
 *
 * @module combat-warmup-engine
 */
import type { CombatSession, CombatWarmupBlock, CombatWarmupItem } from './combat.types';
import { collectGroupPrep } from '../warmup-day.engine';
import { warmupLabel } from '../warmup.engine';

/** Общая часть: фиксированный текст, без медицинских обещаний. */
export const COMBAT_WARMUP_GENERAL = '3′ пульс · лёгкое кардио/скакалка до первого пота';
const CB_WARMUP_PULSE_MIN = 3;
/** Мобилити 2-3 пункта, активация 1-2 — как в задании G5. */
const CB_MOBILITY_MIN = 2;
const CB_MOBILITY_MAX = 3;
const CB_ACTIVATION_MAX = 2;

/** Боевые группы → канон warmup-day (остальные передаются как есть). */
const CB_TO_WARMUP_GROUP: Record<string, string> = {
  neck: 'traps',
  grip: 'forearms',
};

/** Резерв, если группа сессии дала меньше пунктов (порядок — канон warmup-day). */
const MOBILITY_FALLBACK: { id: string; sets: number; reps: number }[] = [
  { id: 'cat_camel', sets: 1, reps: 8 },
  { id: 'thoracic_rotation', sets: 1, reps: 8 },
  { id: 'hip_circle', sets: 1, reps: 10 },
  { id: 'arm_circles', sets: 1, reps: 10 },
];
const ACTIVATION_FALLBACK: { id: string; sets: number; reps: number }[] = [
  { id: 'bird_dog', sets: 1, reps: 8 },
  { id: 'glute_bridge', sets: 1, reps: 10 },
];

/** Та же семья оборудования, что у `equipmentAllows` (combat-equipment): пустой
 *  набор = зал по умолчанию, кабель/прочее = лента доступна, явный `band` —
 *  тоже (P3 review: раньше band-чип не давал ленточных пунктов разминки). */
function hasBandFor(input: { equipment?: string[] } | null | undefined): boolean {
  const eq = (input?.equipment || []).map((s) => String(s).toLowerCase().trim());
  return eq.length === 0 || eq.includes('cable') || eq.includes('other') || eq.includes('band');
}

function toItem(e: { id: string; sets: number; reps: number; note?: string }): CombatWarmupItem {
  return {
    id: e.id,
    label: warmupLabel(e.id),
    sets: e.sets,
    reps: e.reps,
    ...(e.note ? { note: e.note } : {}),
  };
}

/** Пункты из prep с дедупликацией по id, фильтром упражнений сессии и добором резерва. */
function pickItems(
  prep: { id: string; sets: number; reps: number; note?: string }[],
  fallback: { id: string; sets: number; reps: number }[],
  sessionIds: Set<string>,
  min: number,
  max: number,
): CombatWarmupItem[] {
  const out: CombatWarmupItem[] = [];
  const seen = new Set<string>();
  const push = (e: { id: string; sets: number; reps: number; note?: string }) => {
    if (out.length >= max || seen.has(e.id) || sessionIds.has(e.id)) return;
    seen.add(e.id);
    out.push(toItem(e));
  };
  for (const e of prep) push(e);
  for (const e of fallback) {
    if (out.length >= min) break;
    push(e);
  }
  return out;
}

/**
 * Разминка сессии: 3′ пульс + 2-3 мобилити + 1-2 активации (итого 6-8 мин).
 * Пункты, чей id уже есть в упражнениях сессии, не дублируются; лента
 * учитывается по оборудованию входа (без ленты collectGroupPrep сам меняет
 * ленточные пункты на bodyweight-варианты).
 */
export function buildCombatWarmup(sess: CombatSession, input?: { equipment?: string[] } | null): CombatWarmupBlock {
  const hasBand = hasBandFor(input);
  const groups: string[] = [];
  const seenGroups = new Set<string>();
  for (const ex of sess?.exercises || []) {
    const g = String(ex.group || '')
      .trim()
      .toLowerCase();
    if (!g || seenGroups.has(g)) continue;
    seenGroups.add(g);
    groups.push(CB_TO_WARMUP_GROUP[g] || g);
  }
  const prep = groups.length > 0 ? collectGroupPrep(groups, hasBand) : { mobility: [], activation: [] };
  const sessionIds = new Set((sess?.exercises || []).map((ex) => ex.id));
  const mobility = pickItems(prep.mobility, MOBILITY_FALLBACK, sessionIds, CB_MOBILITY_MIN, CB_MOBILITY_MAX);
  const activation = pickItems(prep.activation, ACTIVATION_FALLBACK, sessionIds, 1, CB_ACTIVATION_MAX);
  // 3′ пульс + 2′ мобилити + 2′ активация = 7′; кламп 6-8 — блок никогда не
  // «съедает» время силовой части, а пустой блок не попадает в план.
  const rawMin = CB_WARMUP_PULSE_MIN + (mobility.length > 0 ? 2 : 0) + (activation.length > 0 ? 2 : 0);
  const min = Math.max(6, Math.min(8, rawMin));
  return { min, general: COMBAT_WARMUP_GENERAL, mobility, activation };
}

/** Пункт с дозировкой: «Wall slide 2×10» — название без дозы бесполезно на печати. */
function itemText(i: CombatWarmupItem): string {
  const sets = Number(i.sets);
  const reps = Number(i.reps);
  return Number.isFinite(sets) && Number.isFinite(reps) && sets > 0 && reps > 0
    ? `${i.label} ${sets}×${reps}`
    : i.label;
}

/** Текстовая строка блока для плана/печати/копирования; null — разминки нет. */
export function formatCombatWarmup(block?: CombatWarmupBlock | null): { min: number; text: string } | null {
  if (!block) return null;
  const mobility = block.mobility || [];
  const activation = block.activation || [];
  if (mobility.length === 0 && activation.length === 0) return null;
  const parts: string[] = [block.general || `${CB_WARMUP_PULSE_MIN}′ пульс`];
  if (mobility.length > 0) parts.push(`мобилити: ${mobility.map(itemText).join('; ')}`);
  if (activation.length > 0) parts.push(`активация: ${activation.map(itemText).join('; ')}`);
  return { min: block.min, text: `Разминка ${block.min}′: ${parts.join(' · ')}` };
}
