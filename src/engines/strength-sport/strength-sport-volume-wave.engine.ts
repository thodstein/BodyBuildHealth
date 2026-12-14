/**
 * strength-sport-volume-wave.engine.ts — единый конвейер объёма рабочих недель.
 *
 * Три источника снижения/повышения объёма:
 * - волна (`volumeWavePct`): высокая +A / база 0 / низкая −A (параметр пользователя);
 * - фаза (`femalePhaseMode: 'calendar' | 'symptoms'`): −X% в лютеиновых неделях;
 * - masters (`mastersVolumePct`): −X% рабочих недель (норм в литературе нет — параметр).
 *
 * Раньше каждый источник вызывал свой проход, множители перемножались с округлением
 * на каждом шаге, и суммарное снижение могло уйти ниже −30% без предупреждения.
 * Теперь цель считается ОДИН раз: `round(before × Π factor)`, с логом вклада каждого
 * источника и предупреждением при суммарном снижении > 30%.
 *
 * Не трогаем делод/тейпер (решает вызывающий), соревновательные попытки
 * (сеты из одних повторов) и opener-синглы.
 */
import type { StrengthSportExercise, StrengthSportSession } from './strength-sport.types';
import { isOly } from './strength-sport-pool.engine';

export interface VolumeWaveLimits {
  /** Предел сетов на упражнение (как в finalize: 5, enhanced 3+ года — 6). */
  perExerciseCap: number;
  /** Предел сетов в сессии (sessionLimitsFor(...).maxSets). */
  maxSetsPerSession: number;
  /** Бюджет недели (builder: computeBudget, cycle: ssWeeklyBudget). */
  maxWeekSets: number;
}

export type VolumeScope = 'all' | 'classics' | 'accessories';

/** Семейство лифта для по-лифтовой волны. */
export type WaveFamily = 'snatch' | 'cleanJerk' | 'squat' | 'pull';

export function waveFamilyOf(id: string): WaveFamily | null {
  if (/pull/.test(id)) return 'pull';
  if (/snatch/.test(id)) return 'snatch';
  if (/clean|jerk/.test(id)) return 'cleanJerk';
  if (/squat/.test(id)) return 'squat';
  return null;
}

export interface VolumeSource {
  id: 'wave' | 'phase' | 'masters';
  label: string;
  /** Множитель источника (1 = не влияет). */
  factor: number;
}

export interface VolumePipelineResult {
  before: number;
  after: number;
  /** Запрошенная цель по амплитудам (без учёта бюджета/капов). */
  requested: number;
  /** Цель после ограничения бюджетом недели. */
  target: number;
  /** Итоговый множитель (произведение источников). */
  factor: number;
  /** Фактическое изменение в % (отрицательное = снижение). */
  pct: number;
  sources: VolumeSource[];
  /** Суммарное снижение > 30% — повод предупредить. */
  tooDeep: boolean;
  /** Запрошенное снижение ограничено −30% (защита от «тройного» снижения). */
  clamped: boolean;
}

/** Множитель недели по индексу рабочей недели: высокая → база → низкая. */
export function volumeWaveFactor(index: number, amp: number): number {
  const step = [1, 0, -1][((index % 3) + 3) % 3];
  return 1 + amp * step;
}

/** Кламп амплитуды: 0..20%. */
export function clampVolumeWaveAmp(pct: unknown): number {
  return Math.min(0.2, Math.max(0, (Number(pct) || 0) / 100));
}

const setsOf = (sessions: StrengthSportSession[]): number =>
  sessions.reduce((a, s) => a + s.exercises.reduce((x, e) => x + e.sets, 0), 0);

/** Подпись с числом сетов у переносок/кондиции («3×20м», «3×10с»). */
function syncSetLabel(ex: StrengthSportExercise): void {
  if (typeof ex.reps === 'string' && /^\d+×/.test(ex.reps)) {
    ex.reps = ex.reps.replace(/^\d+/, String(ex.sets));
  }
}

function hasOpener(ex: StrengthSportExercise): boolean {
  return ((ex.workSets as any[]) || []).some((ws: any) => ws && ws.opener);
}

/**
 * Упражнение состоит только из соревновательных попыток (3×1 рывок/толчок,
 * mock-старт). Такие сеты не режем: иначе тест-неделя молча теряет попытку,
 * а карточка старта продолжает показывать три.
 */
function isAttemptsOnly(ex: StrengthSportExercise): boolean {
  const ws = ((ex.workSets as any[]) || []).filter(Boolean);
  return ws.length > 0 && ws.every((x: any) => Number(x.reps) === 1);
}

/** Входит ли упражнение в выбранную область волны. */
function inScope(ex: StrengthSportExercise, scope: VolumeScope): boolean {
  if (scope === 'classics') return isOly(ex.id);
  if (scope === 'accessories') return ex.role !== 'primary';
  return true;
}

/**
 * Приводит сумму сетов недели к round(before × factor) за один проход.
 *
 * −: снимаем сеты по одному (вспомогательные до 1, основные до 2), открывашку
 * и соревновательные попытки не трогаем. +: добавляем сеты по одному (основные,
 * затем вспомогательные) в пределах cap / maxSets сессии / бюджета недели.
 */
export function applyVolumeTarget(
  sessions: StrengthSportSession[],
  factor: number,
  limits: VolumeWaveLimits,
  scope: VolumeScope = 'all',
  filter?: (ex: StrengthSportExercise) => boolean,
): { before: number; after: number; requested: number; target: number } {
  const inFilter = (e: StrengthSportExercise) => !filter || filter(e);
  const sumFiltered = () =>
    sessions.reduce((a, s) => a + s.exercises.reduce((x, e) => x + (inFilter(e) ? e.sets : 0), 0), 0);
  const before = sumFiltered();
  const weekTotal = setsOf(sessions);
  const requested = Math.max(0, Math.round(before * factor));
  const cap = Math.max(1, Math.floor(limits.perExerciseCap || 5));
  const weekCap = Math.max(0, Math.floor(limits.maxWeekSets || 0));
  // Недельный бюджет общий: цель семьи ограничена остатком бюджета недели.
  const headroom = weekCap > 0 ? Math.max(0, weekCap - (weekTotal - before)) : Number.POSITIVE_INFINITY;
  const goal = Math.min(requested, headroom);

  if (goal < before) {
    let diff = before - goal;
    const slots: Array<{ ex: StrengthSportExercise; floor: number }> = [];
    for (const sess of sessions) {
      const candidates = sess.exercises.filter(
        (e) => !hasOpener(e) && !isAttemptsOnly(e) && inScope(e, scope) && inFilter(e),
      );
      for (const order of ['accessory', 'primary'] as const) {
        for (const e of candidates) {
          if ((e.role === 'primary' ? 'primary' : 'accessory') !== order) continue;
          const floor = order === 'primary' ? 2 : 1;
          if (e.sets > floor) slots.push({ ex: e, floor });
        }
      }
    }
    let guard = 0;
    while (diff > 0 && guard++ < 500) {
      let changed = false;
      for (const slot of slots) {
        if (diff <= 0) break;
        if (slot.ex.sets > slot.floor) {
          slot.ex.sets -= 1;
          slot.ex.workSets = slot.ex.workSets.slice(0, slot.ex.sets);
          syncSetLabel(slot.ex);
          diff -= 1;
          changed = true;
        }
      }
      if (!changed) break;
    }
  } else if (goal > before) {
    let add = goal - before;
    const buildSlots = (kind: 'primary' | 'accessory') =>
      sessions.flatMap((s) =>
        s.exercises.filter((e) => {
          const isPrimary = e.role === 'primary';
          if (kind === 'primary' ? !isPrimary : isPrimary) return false;
          if (hasOpener(e) || !inScope(e, scope) || !inFilter(e)) return false;
          if (e.sets >= cap) return false;
          const sessTotal = s.exercises.reduce((a, x) => a + x.sets, 0);
          return sessTotal < limits.maxSetsPerSession;
        }),
      );
    const slots = [...buildSlots('primary'), ...buildSlots('accessory')];
    let guard = 0;
    while (add > 0 && guard++ < 500) {
      let changed = false;
      for (const ex of slots) {
        if (add <= 0) break;
        if (ex.sets >= cap) continue;
        const sess = sessions.find((s) => s.exercises.includes(ex));
        const sessTotal = sess ? sess.exercises.reduce((a, x) => a + x.sets, 0) : 0;
        if (sess && sessTotal >= limits.maxSetsPerSession) continue;
        const last = ex.workSets[ex.workSets.length - 1];
        if (!last) continue;
        ex.sets += 1;
        ex.workSets = [...ex.workSets, { ...last }];
        syncSetLabel(ex);
        add -= 1;
        changed = true;
      }
      if (!changed) break;
    }
  }
  return { before, after: sumFiltered(), requested, target: goal };
}

export interface WaveByLiftResult {
  before: number;
  after: number;
  families: Array<{ family: WaveFamily; factor: number; before: number; after: number }>;
}

/** Волна по семействам лифтов: у каждого своя амплитуда, наборы не пересекаются. */
export function applyVolumeByLift(
  sessions: StrengthSportSession[],
  factors: Partial<Record<WaveFamily, number>>,
  limits: VolumeWaveLimits,
): WaveByLiftResult {
  const before = setsOf(sessions);
  const families: WaveByLiftResult['families'] = [];
  for (const family of ['snatch', 'cleanJerk', 'squat', 'pull'] as const) {
    const f = Number(factors[family]);
    if (!Number.isFinite(f) || Math.abs(f - 1) < 0.001) continue;
    const res = applyVolumeTarget(sessions, f, limits, 'all', (ex) => waveFamilyOf(ex.id) === family);
    if (res.before > 0) families.push({ family, factor: f, before: res.before, after: res.after });
  }
  return { before, after: setsOf(sessions), families };
}

/** Совместимость: волна без фазы/masters, вся область. */
export function applyVolumeWave(
  sessions: StrengthSportSession[],
  factor: number,
  limits: VolumeWaveLimits,
): { before: number; after: number; requested: number; target: number } {
  return applyVolumeTarget(sessions, factor, limits, 'all');
}

/**
 * Единый проход объёма: волна × фаза × masters за один расчёт, с логом вклада.
 */
export function applyVolumePipeline(
  sessions: StrengthSportSession[],
  opts: {
    waveFactor?: number;
    phasePct?: number;
    mastersPct?: number;
    scope?: VolumeScope;
    limits: VolumeWaveLimits;
  },
): VolumePipelineResult {
  const wave = Number.isFinite(Number(opts.waveFactor)) ? Number(opts.waveFactor) : 1;
  const phase = Math.max(0, Math.min(20, Number(opts.phasePct) || 0)) / 100;
  const masters = Math.max(0, Math.min(20, Number(opts.mastersPct) || 0)) / 100;
  const requestedFactor = wave * (1 - phase) * (1 - masters);
  // Защита от тройного снижения: больше −30% не применяем, но честно сообщаем.
  const factor = Math.max(0.7, requestedFactor);
  const sources: VolumeSource[] = [];
  if (Math.abs(wave - 1) > 0.001) {
    sources.push({ id: 'wave', label: 'волна', factor: wave });
  }
  if (phase > 0) sources.push({ id: 'phase', label: 'фаза', factor: 1 - phase });
  if (masters > 0) sources.push({ id: 'masters', label: 'masters', factor: 1 - masters });

  const before = setsOf(sessions);
  if (!sources.length) {
    return {
      before,
      after: before,
      requested: before,
      target: before,
      factor: 1,
      pct: 0,
      sources,
      tooDeep: false,
      clamped: false,
    };
  }
  const res = applyVolumeTarget(sessions, factor, opts.limits, opts.scope || 'all');
  const pct = res.before > 0 ? Math.round(((res.after - res.before) / res.before) * 100) : 0;
  return { ...res, factor, pct, sources, tooDeep: requestedFactor < 0.7, clamped: requestedFactor < 0.7 };
}

/** Человекочитаемая строка для rationale (единая для builder и цикла). */
export function volumePipelineReport(result: VolumePipelineResult, params?: { waveAmpPct?: number }): string {
  const parts: string[] = [];
  const wave = result.sources.find((s) => s.id === 'wave');
  if (wave) {
    const amp = params?.waveAmpPct ?? Math.round(Math.abs(wave.factor - 1) * 100);
    parts.push(`волна ±${amp}% (высокая/база/низкая)`);
  }
  for (const s of result.sources) {
    if (s.id === 'wave') continue;
    parts.push(`${s.label} −${Math.round((1 - s.factor) * 100)}%`);
  }
  const head = parts.length ? parts.join(' + ') : 'без изменений';
  return `Объём недели: ${head} → ${result.pct}% (целые сеты, бюджет недели — предел; до финальных ограничителей)`;
}
