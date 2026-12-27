/**
 * arm-acwr.engine.ts — ACWR для армдневника, с отдельным tendon-ACWR (сухожилия 3× медленнее).
 * Использует toDailyLoads/acuteChronicRatio из training-load.engine.
 * D2: + per-muscle ACWR из дневника тренировок (нагрузка дня = сумма сетов),
 * parity BB `computePerMuscleACWR` + PL ACWR-зоны ok <1.3 / caution 1.3–1.5 / danger ≥1.5.
 */
import { toDailyLoads, acuteChronicRatio, type DayLoad } from '../pro/training-load.engine';
import { localIsoDate, shiftIsoDate, isIsoDate } from '../../core/local-date';
import type { ArmPlan } from './arm-types';
import { canonicalizeArmMuscle, isArmTendonMuscle } from './arm-tendon-sets.engine';
import { armMuscleOfExercise } from './arm-diary-weak-detection.engine';

export interface ArmAcwrInput {
  sessions: Array<{ dateIso: string; sRpe: number; durationMin: number; isTendon?: boolean; isTable?: boolean }>;
}
export interface ArmAcwrResult {
  overall: { ratio: number };
  tendon: { ratio: number } | null;
  tablePct: number;
  advice: string[]; // факт, без оценки риска
}

export function isTendonSession(exercises: Array<{ muscle: string }>): boolean {
  return exercises.some((e) => isArmTendonMuscle(e.muscle));
}

export function calcTendonAcwr(
  plan?: ArmPlan,
  srpeSessions?: Array<{ date: string; sRpe: number; minutes?: number; durationMin?: number; exercises?: any[] }>,
): { ratio: number } | null {
  if (!srpeSessions || srpeSessions.length < 3) return null;
  const norm = srpeSessions.map((s) => ({
    ...s,
    durationMin: (s as any).durationMin ?? (s as any).minutes ?? 60,
    sRPE: (s as any).sRpe ?? (s as any).sRPE,
  }));
  const tendonLoads = toDailyLoads(
    norm.filter((s) => {
      if (!(s as any).exercises) return true;
      return isTendonSession((s as any).exercises);
    }) as any,
  );
  if (tendonLoads.length < 5) return null;
  const r = acuteChronicRatio(tendonLoads as any);
  return { ratio: Math.round(r.ratio * 100) / 100 };
}

export function buildArmAcwr(input: ArmAcwrInput): ArmAcwrResult {
  const daily = toDailyLoads(
    input.sessions.map((s) => ({ date: s.dateIso, sRPE: s.sRpe, durationMin: s.durationMin }) as any) as any,
  );
  const overallRaw = daily.length >= 2 ? acuteChronicRatio(daily as any) : ({ ratio: 1 } as any);
  const overall = { ratio: Math.round(overallRaw.ratio * 100) / 100 };
  const tendonSessions = input.sessions.filter((s) => s.isTendon);
  const tendonDaily = toDailyLoads(
    tendonSessions.map((s) => ({ date: s.dateIso, sRPE: s.sRpe, durationMin: s.durationMin }) as any) as any,
  );
  let tendon: ArmAcwrResult['tendon'] = null;
  if (tendonDaily.length >= 5) {
    const tr = acuteChronicRatio(tendonDaily as any);
    tendon = { ratio: Math.round(tr.ratio * 100) / 100 };
  }
  const tableCount = input.sessions.filter((s) => s.isTable).length;
  const tablePct = input.sessions.length ? Math.round((tableCount / input.sessions.length) * 100) : 0;
  const advice: string[] = [];
  advice.push(`ACWR ${overall.ratio} — факт`);
  if (tendon) advice.push(`Tendon ACWR ${tendon.ratio} — факт`);
  advice.push(`Table ${tablePct}% — факт`);
  return { overall, tendon, tablePct, advice };
}

export function acwrAdviceForPlan(acwr: ArmAcwrResult | null): string {
  if (!acwr) return 'нет данных (нужен дневник sRPE ≥2 сесс.)';
  return `ACWR ${acwr.overall.ratio} — факт`;
}

// ── D2: per-muscle ACWR ──

export type ArmAcwrZone = 'ok' | 'caution' | 'danger';

export interface ArmMuscleAcwr {
  muscle: string;
  acute: number;
  chronic: number;
  ratio: number;
  zone: ArmAcwrZone;
}

export interface ArmAcwrDaySession {
  date: string;
  exercises: Array<{
    muscleGroup?: string;
    muscle?: string;
    exerciseName?: string;
    name?: string;
    exerciseId?: string;
    sets: Array<unknown>;
  }>;
}

function dayNum(iso: string): number {
  const t = new Date(iso + 'T12:00:00').getTime();
  return Number.isFinite(t) ? Math.floor(t / 86400000) : NaN;
}

function muscleOf(ex: {
  muscleGroup?: string;
  muscle?: string;
  exerciseName?: string;
  name?: string;
  exerciseId?: string;
}): string | null {
  const direct = String((ex as any)?.muscleGroup || (ex as any)?.muscle || '')
    .toLowerCase()
    .trim();
  if (direct) return direct;
  // Аудит 2026-10 было→стало: живые писатели дневника (DiaryRecordingForm/ExecutionZone/
  // QuickEntry) пишут только имя/id, `hub-diary` оставляет muscleGroup=undefined →
  // canonicalizeArmMuscle(null) → continue → per-muscle ACWR был ПУСТ ВСЕГДА (фича D2 мертва).
  // Единый экстрактор с `armMuscleOfExercise` (тот же, что у diary-weak-detection).
  try {
    return armMuscleOfExercise(ex as any);
  } catch {
    /* некритичный fallback: экстрактор мышцы не разобрал упражнение → мышца не определена (null) */
    return null;
  }
}

export function armAcwrZoneFor(ratio: number | null): ArmAcwrZone {
  if (ratio == null || !Number.isFinite(ratio)) return 'ok';
  if (ratio >= 1.5) return 'danger';
  if (ratio >= 1.3) return 'caution';
  return 'ok';
}

/** Дневные нагрузки по мышцам за последние 28д: muscle → dayIdx(0=сегодня) → сеты. */
export function armDailyLoadsByMuscle(sessions: ArmAcwrDaySession[], referenceIso?: string): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  try {
    // Аудит 2026-10 было→стало: дефолт был UTC-днём (Math.floor(Date.now()/86400000)) —
    // в UTC+X вечером/ночью «сегодня» уезжало на сутки, окно 28д съезжало. Канон — localIsoDate.
    const ref = referenceIso ? dayNum(referenceIso.slice(0, 10)) : dayNum(localIsoDate());
    if (!Number.isFinite(ref)) return out;
    for (const s of sessions || []) {
      const d = dayNum(String((s as any)?.date || '').slice(0, 10));
      if (!Number.isFinite(d)) continue;
      const age = ref - d;
      if (age < 0 || age >= 28) continue;
      for (const ex of (s as any)?.exercises || []) {
        const rawMuscle = muscleOf(ex as any);
        const m = canonicalizeArmMuscle(rawMuscle);
        if (!m) continue;
        const cnt = Array.isArray((ex as any)?.sets) ? (ex as any).sets.length : 0;
        if (!out[m]) out[m] = new Array(28).fill(0);
        out[m][age] += cnt;
      }
    }
  } catch {
    /* некритичный fallback: битые данные дневника → возвращаем уже накопленные нагрузки */
  }
  return out;
}

export function computeArmPerMuscleACWR(
  sessions: ArmAcwrDaySession[],
  referenceIso?: string,
): Record<string, ArmMuscleAcwr> {
  const out: Record<string, ArmMuscleAcwr> = {};
  const rawRef = String(referenceIso ?? '').slice(0, 10);
  const refIso = isIsoDate(rawRef) ? rawRef : localIsoDate();
  const loads = armDailyLoadsByMuscle(sessions, refIso);
  for (const [m, days] of Object.entries(loads)) {
    // 28.11.2026 было→стало: per-muscle ACWR считался вторым методом (средние за 7/28
    // календарных дней) рядом с каноном training-load. Теперь ряд «сеты по дням»
    // переводится в DayLoad и идёт через acuteChronicRatio (дефолт ewma_uncoupled).
    // Пол 100 AU/день задан для sRPE-нагрузки; здесь load — сеты, поэтому floor=0.
    const daily: DayLoad[] = [];
    for (let age = 0; age < days.length; age++) {
      const load = Number(days[age]);
      if (!(load > 0)) continue;
      daily.push({ date: shiftIsoDate(refIso, -age), load });
    }
    if (daily.length === 0) continue;
    const r = acuteChronicRatio(daily, refIso, 7, 28, { chronicFloor: 0 });
    if (!(r.chronic > 0)) continue;
    out[m] = { muscle: m, acute: r.acute, chronic: r.chronic, ratio: r.ratio, zone: armAcwrZoneFor(r.ratio) };
  }
  return out;
}

/** Худшая зона среди мышц точки (для diagnoseArmWeakCause). Нет данных → null. */
export function worstArmAcwrZone(map: Record<string, ArmMuscleAcwr>, muscles: string[]): ArmAcwrZone | null {
  let worst: ArmAcwrZone | null = null;
  const rank: Record<ArmAcwrZone, number> = { ok: 0, caution: 1, danger: 2 };
  for (const m of muscles || []) {
    const z = map[m]?.zone;
    if (!z) continue;
    if (worst == null || rank[z] > rank[worst]) worst = z;
  }
  return worst;
}

/** Сводка для UI: сколько мышц в caution/danger. */
export function armAcwrSummary(map: Record<string, ArmMuscleAcwr>): { danger: string[]; caution: string[] } {
  const danger: string[] = [];
  const caution: string[] = [];
  for (const [m, v] of Object.entries(map)) {
    if (v.zone === 'danger') danger.push(m);
    else if (v.zone === 'caution') caution.push(m);
  }
  return { danger, caution };
}
