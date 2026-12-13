/**
 * combat-mesocycle.ts — кросс-мезоцикл для единоборств (изолировано).
 * Прогрессия +2.5кг compound / +1кг изоляция при успехе, ACWR-aware, без агрессии.
 */
import type { CombatPlan } from './combat.types';
import type { CombatInput } from './combat.types';
// канон сериализации входов — один на combatPlanId и combatMesocycleHash
import { canonicalInputValue } from './combat-builder.engine';
import { clampInSeasonSessions } from './combat-periodization.engine';

function bumpWeight(v: number, isCompound: boolean): number {
  const inc = isCompound ? 2.5 : 1.0;
  return Math.round((v + inc) / 0.5) * 0.5;
}

export function applyCombatMesocycle(prev: CombatPlan | null, nextInput: CombatInput): CombatInput {
  if (!prev) return nextInput;
  const next: CombatInput = { ...nextInput, previousPlanId: prev.id } as any;
  const prevSnap: any = prev.inputSnapshot || {};
  // G13: упражнения с фактом «верх диапазона при RIR<=2» уже получают шаг от
  // билдера. Кросс-мезо бамп по тому же id дал бы два шага за один пересбор —
  // такие id пропускаем (explicit next-значение сохраняется как есть).
  const factTopIds = new Set<string>();
  const factProgress = nextInput.diaryFactProgress;
  if (factProgress && typeof factProgress === 'object') {
    for (const [id, entry] of Object.entries(factProgress)) {
      if (entry?.topOfRange === true) factTopIds.add(String(id).toLowerCase());
    }
  }
  // ACWR guard + diary plateau guard (как у strength-sport и BB)
  const acwrDanger = (nextInput as any).acwr?.zone === 'dangerous';
  const trends: any[] = (nextInput as any).diaryTrendCB || [];
  const hasPlateau =
    Array.isArray(trends) && trends.some((t: any) => typeof t.changePct === 'number' && t.changePct < -5);
  // PRO-3: `(nextInput as any).warnings` не объявлено в CombatInput и никем не
  // пишется — вторая половина условия была мертва (`plateauHold` всегда сводился
  // к Plateau diary). Вместо выдумывания поля берём РЕАЛЬНЫЙ источник предупреждений
  // предыдущего плана: >=5 warnings'ов в его validation = тот же сигнал
  // «цикл идёт тяжело», а не пустой сотрудник.
  const prevWarn: any[] = Array.isArray((prev as any).validation?.warnings) ? (prev as any).validation.warnings : [];
  const hasWarnings = prevWarn.length > 4;
  const plateauHold = hasPlateau || hasWarnings;
  const factor = acwrDanger ? 0.97 : 1.0;
  const busted = acwrDanger || plateauHold;

  // workMaxByExercise прогрессия; осознанное снижение свято (травма/делоад/
  // возврат) — его не затираем бампом; равные и повышенные прогрессируют
  const prevWmEx: Record<string, number> = (prevSnap as any).workMaxByExercise || (prev as any).workMaxByExercise || {};
  const nextWmEx: Record<string, number> = { ...((nextInput as any).workMaxByExercise || {}) };
  const compoundIds = new Set([
    'bench_bar',
    'row_bar',
    'squat',
    'front_squat',
    'rdl',
    'trap_bar_dead',
    'zercher_squat',
    'ohp',
    'push_press',
    'hang_clean',
    'high_pull',
  ]);
  for (const [k, v] of Object.entries(prevWmEx)) {
    if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) continue;
    const explicit = nextWmEx[k];
    if (explicit !== undefined && explicit < v) continue;
    const base = explicit ?? v;
    // G13: факт-шаг делает билдер; второй бамп по этому же id запрещён.
    if (factTopIds.has(k.toLowerCase())) {
      nextWmEx[k] = base;
      continue;
    }
    const isComp = compoundIds.has(k);
    let bumped = busted ? Math.round((base * factor) / 0.5) * 0.5 : bumpWeight(base, isComp);
    // для weight_cut — не бампаем вниз, только поддерживаем
    if ((nextInput as any).goal === 'weight_cut') bumped = base;
    nextWmEx[k] = bumped;
  }
  // групповой workMax — аналогично +2.5 для основных групп (снижение свято)
  const prevWm: Record<string, number> = (prevSnap as any).workMax || {};
  const nextWm: Record<string, number> = { ...((nextInput as any).workMax || {}) };
  for (const [k, v] of Object.entries(prevWm)) {
    if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) continue;
    const explicit = nextWm[k];
    if (explicit !== undefined && explicit < v) continue;
    const base = explicit ?? v;
    const isComp = ['chest', 'back', 'quads', 'hamstrings', 'shoulders'].includes(k);
    let bumped = busted ? Math.round((base * factor) / 0.5) * 0.5 : bumpWeight(base, isComp);
    if ((nextInput as any).goal === 'weight_cut') bumped = base;
    nextWm[k] = bumped;
  }
  if (Object.keys(nextWmEx).length) (next as any).workMaxByExercise = nextWmEx;
  if (Object.keys(nextWm).length) (next as any).workMax = nextWm;
  // лёгкая прогрессия объёма: если не опасный ACWR и не weight_cut — можно +1 сет к neck/grip при недогрузе, но оставляем builder'у
  return next;
}

/**
 * P0-6: хэш значимых входов сборки — защита от «храповика»: повторная сборка
 * с теми же параметрами не бампает веса второй раз (прецедент he_ss_prog_hash_v1).
 */
export function combatMesocycleHash(input: CombatInput): string {
  const src: any = input as any;
  const stable = {
    discipline: src.discipline,
    goal: src.goal,
    level: src.level,
    weeks: src.weeks,
    daysPerWeek: src.daysPerWeek,
    patternId: src.patternId || null,
    workMax: src.workMax || null,
    workMaxByExercise: src.workMaxByExercise || null,
    weightCutKg: src.weightCutKg ?? 0,
    fightDate: src.fightDate || null,
    methodology: src.methodology || null,
    dupMode: src.dupMode || null,
    intensityTech: src.intensityTech || null,
    periodizationModel: src.periodizationModel || null,
    outside: src.outsideLoad ? { s: src.outsideLoad.sessionsPerWeek ?? 0 } : null,
    sparring: src.sparringLoad
      ? {
          h: src.sparringLoad.hardSparSessions ?? 0,
          t: src.sparringLoad.techSparSessions ?? 0,
          w: src.sparringLoad.wrestlingSessions ?? 0,
        }
      : null,
    // G11: сезонный режим — значимый вход; при 'off'/отсутствии ключа хэш
    // старых планов не меняется (иначе лишний мезо-бамп).
    ...(src.seasonMode === 'in_season'
      ? { seasonMode: src.seasonMode, inSeasonSessions: clampInSeasonSessions(src.inSeasonSessions) }
      : {}),
  };
  // PRO-4 review: сырой JSON.stringify был чувствителен к порядку ключей в
  // workMax/workMaxByExercise → переставленные карты давали новый хэш и лишний бамп.
  const s = JSON.stringify(canonicalInputValue(stable));
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

/**
 * P0-6: применять ли кросс-мезо прогрессию. НЕ применяем, если:
 *  - нет предыдущего плана;
 *  - предыдущий план другой дисциплины (веса не переезжают бокс→борьба);
 *  - хэш входов совпадает с последней успешной сборкой (идемпотентный пересбор).
 */
export function shouldApplyCombatMesocycle(
  prev: CombatPlan | null,
  input: CombatInput,
  lastHash: string | null,
): boolean {
  if (!prev) return false;
  if (prev.discipline !== (input.discipline as any)) return false;
  return lastHash !== combatMesocycleHash(input);
}

export function combatMesocycleSummary(prev: CombatPlan | null, next: CombatInput): string[] {
  if (!prev) return ['Первый мезоцикл — база без прогрессии'];
  const lines: string[] = [`Пред. план ${prev.discipline} ${prev.weeks}нед ${prev.patternId} → прогрессия`];
  const pEx = (prev.inputSnapshot as any)?.workMaxByExercise || {};
  const nEx = (next as any).workMaxByExercise || {};
  for (const k of Object.keys(pEx)) if (pEx[k] !== nEx[k]) lines.push(`${k}: ${pEx[k]} → ${nEx[k]} кг`);
  if (lines.length === 1) lines.push('Веса сохранены (weight_cut/ACWR caution — без бампа)');
  // P6: per-exercise покрытие дневника (без смены весов — только видимость)
  const idx = (next as any).diaryLastResultIndex as Record<string, { e1rm: number }> | undefined;
  if (idx && typeof idx === 'object') {
    const keys = Object.keys(idx);
    if (keys.length)
      lines.push(
        `Дневник per-exercise: ${keys.length} упр. с e1RM за 28д (${keys.slice(0, 4).join(', ')}${keys.length > 4 ? '…' : ''})`,
      );
  }
  return lines;
}
