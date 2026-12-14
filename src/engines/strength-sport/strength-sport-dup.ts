/**
 * strength-sport-dup.ts — изолированный DUP (Daily Undulating Periodization) для ТА/стронга.
 * Тяж/лёг волны внутри недели: нечётные сессии — тяж (RIR 0-1, 1-3 повт), чётные — лёг (RIR 2-3, 3-6).
 * Только зал, не трогает outside.
 */
import type { StrengthSportExercise, StrengthSportPlan } from './strength-sport.types';
import { recomputeAllWeekTotals, syncExerciseFromSets } from './strength-sport-aggregates';

export type DUPMode = 'off' | 'heavy_light' | 'wave';

/**
 * После DUP-волны агрегаты упражнения обязаны совпадать с workSets:
 * ex.weight/reps/rir/sets — из фактических сетов, иначе карточка показывает
 * старый вес/повторы, а недельный тоннаж — старую раскладку.
 */
/** Пометить сессию DUP-волной (pct = вес/ПМ, метка — отдельно). */
function labelSession(sess: { exercises: StrengthSportExercise[] }, label: string): void {
  for (const ex of sess.exercises) {
    for (const ws of ex.workSets || []) {
      if (!(ws as any).opener) (ws as any).dupLabel = label;
    }
  }
}

function syncAfterDup(ex: StrengthSportExercise): void {
  const sets = Array.isArray(ex.workSets) ? ex.workSets : [];
  if (!sets.length) return;
  const first: any = sets[0];
  const prevLabel = String(ex.reps ?? '');
  syncExerciseFromSets(ex);
  // Переноски/удержания: подпись — дистанция/время, а не «1».
  if (first?.distanceM) ex.reps = `${ex.sets}×${first.distanceM}м`;
  else if (/с|мин/i.test(prevLabel)) ex.reps = prevLabel;
}

export function applyDUP(plan: StrengthSportPlan, mode: DUPMode = 'heavy_light'): StrengthSportPlan {
  if (mode === 'off') return plan;
  // PRO: beginner не получает DUP (только intermediate+)
  const lvl = (plan as any).level || 'intermediate';
  if (lvl === 'beginner') return plan;
  const isStrongman = (plan as any).mode === 'strongman';
  for (const wk of plan.weeksData) {
    if (wk.deload) continue;
    wk.sessions.forEach((sess, idx) => {
      // Strongman event_day conjugate: max / dynamic / rep ротация внутри ивента
      if (isStrongman && sess.sessionTag === 'event_day') {
        const wave = idx % 3;
        const sessionLabel = wave === 0 ? 'max' : wave === 1 ? 'дин' : 'реп';
        for (const ex of sess.exercises) {
          const isCarry = ['yoke', 'farmers', 'carry', 'husafell', 'frame', 'zercher'].some((k) => ex.id.includes(k));
          const isStone = ['stone', 'sandbag', 'keg', 'tire'].some((k) => ex.id.includes(k));
          if (wave === 0 && isCarry) {
            // max
            ex.rir = Math.max(0, ex.rir - 1);
            ex.workSets = ex.workSets.map((s) => {
              if ((s as any).opener) return s; // Planner PRO: opener-сингл волна не трогает
              return {
                ...s,
                rir: ex.rir,
                pct: Math.min(95, (s.pct || 80) + 5),
                weight: Math.round((s.weight * 1.05) / 2.5) * 2.5,
              };
            });
            syncAfterDup(ex);
          } else if (wave === 1 && isStone) {
            // dynamic — скорость
            ex.workSets = ex.workSets.map((s) => {
              if ((s as any).opener) return s; // Planner PRO: opener-сингл волна не трогает
              return { ...s, tempo: 'X-0-X-0', rir: Math.min(3, ex.rir + 1) };
            });
          } else if (wave === 2) {
            // rep — объём
            ex.rir = Math.min(4, ex.rir + 1);
            ex.workSets = ex.workSets.map((s) => {
              if ((s as any).opener) return s; // Planner PRO: opener-сингл волна не трогает (иначе 1×90 → 2×82)
              return {
                ...s,
                rir: ex.rir,
                reps: Math.min(6, s.reps + 1),
                pct: Math.max(60, (s.pct || 80) - 5),
                weight: Math.round((s.weight * 0.95) / 2.5) * 2.5,
              };
            });
            syncAfterDup(ex);
          }
        }
        labelSession(sess, sessionLabel);
        return;
      }
      if (mode === 'wave') {
        // wave: тяж(90%) / средн(80%) / лёгк(70%) — pct относительно исходного 75-88
        const wave = idx % 3;
        const sessionLabel = wave === 0 ? 'тяж' : wave === 1 ? 'сред' : 'лёг';
        for (const ex of sess.exercises) {
          if (wave === 0) {
            ex.rir = Math.max(0, ex.rir - 1);
            ex.workSets = ex.workSets.map((s) => {
              if ((s as any).opener) return s; // Planner PRO: opener-сингл волна не трогает
              const basePct = s.pct || 80;
              const targetPct = Math.min(95, Math.max(60, basePct + 5));
              const w = Math.round((s.weight * (targetPct / basePct)) / 2.5) * 2.5;
              return {
                ...s,
                rir: ex.rir,
                reps: Math.max(1, s.reps - 1),
                pct: targetPct,
                weight: Number.isFinite(w) ? w : s.weight,
              };
            });
            syncAfterDup(ex);
          } else if (wave === 1) {
          } else {
            ex.rir = Math.min(4, ex.rir + 1);
            ex.workSets = ex.workSets.map((s) => {
              if ((s as any).opener) return s; // Planner PRO: opener-сингл волна не трогает (иначе 1×90 → 2×82)
              const basePct = s.pct || 80;
              const targetPct = Math.max(60, basePct - 8);
              const w = Math.round((s.weight * (targetPct / basePct)) / 2.5) * 2.5;
              return {
                ...s,
                rir: ex.rir,
                reps: Math.min(12, s.reps + 1),
                pct: targetPct,
                weight: Number.isFinite(w) ? w : s.weight,
              };
            });
            syncAfterDup(ex);
          }
        }
        labelSession(sess, sessionLabel);
      } else {
        const isHeavy = idx % 2 === 0;
        const sessionLabel = isHeavy ? 'тяж' : 'лёг';
        for (const ex of sess.exercises) {
          if (isHeavy) {
            ex.rir = Math.max(0, ex.rir - 1);
            ex.workSets = ex.workSets.map((s) => {
              if ((s as any).opener) return s; // Planner PRO: opener-сингл волна не трогает
              // тяж — вес +5% если был 1-3 повт, иначе как есть + корректировка reps
              const w = Math.round((s.weight * 1.03) / 2.5) * 2.5;
              return {
                ...s,
                rir: ex.rir,
                reps: Math.max(1, s.reps - 1),
                weight: w,
                pct: Math.min(95, (s.pct || 80) + 3),
              };
            });
            syncAfterDup(ex);
          } else {
            ex.rir = Math.min(4, ex.rir + 1);
            ex.workSets = ex.workSets.map((s) => {
              if ((s as any).opener) return s; // Planner PRO: opener-сингл волна не трогает
              const w = Math.round((s.weight * 0.95) / 2.5) * 2.5;
              return {
                ...s,
                rir: ex.rir,
                reps: Math.min(12, s.reps + 1),
                weight: w,
                pct: Math.max(60, (s.pct || 80) - 3),
              };
            });
            syncAfterDup(ex);
          }
        }
        labelSession(sess, sessionLabel);
      }
    });
  }
  // Недельные суммы — по фактическим workSets после волн (а не по старой раскладке).
  recomputeAllWeekTotals(plan.weeksData);
  plan.rationale.push(
    `DUP ${mode}: ${mode === 'wave' ? 'волна тяж/средн/лёгк (90/80/70%)' : 'тяж/лёг волны внутри недели'}`,
  );
  return plan;
}
