/**
 * combat-diary.engine.ts — per-group e1RM тренд для единоборств.
 * Для шеи/хвата e1RM считаем условно (вес × (1+reps/30)), для базы — как у strength.
 * Даёт тренд для мезоцикла + ACWR совместимость.
 */

import type { CombatInput, CombatPlan } from './combat.types';
import { cbExerciseName } from './combat-builder.engine';

export interface DiaryTrendCB {
  group: string; // neck | grip | legs | push | pull | rotational
  changePct: number;
  recentMax: number;
  prevMax: number;
}

function epley(weight: number, reps: number): number {
  return weight * (1 + reps / 30);
}

function groupForExercise(nameOrId: string): string | null {
  const n = nameOrId.toLowerCase();
  // PRO-8: плеер пишет в дневник РУС sketch-имя упражнения ('Жим лёжа'), а не id.
  // Без русских маркеров groupForExercise возвращал null, тренды групп были пусты
  // и авторегуляция по дневнику молча не работала.
  if (/шея|изометри/.test(n)) return 'neck';
  if (/лэндмайн|паллоф|медбол|кувалда|канат|ротац/.test(n)) return 'rotational';
  if (/кист|хват|щипок|валик|фермер|полотенц|канат/.test(n)) return 'grip';
  if (/жим|отжим/.test(n)) return 'push';
  if (/тяга|подтяг|швунг/.test(n)) return 'pull';
  if (/присед|выпад|румын|болгар|казач|нордик|ghr|зашаг|мост|прыж|толчок|рывок/.test(n)) return 'legs';
  if (/жук|лодочк|планк|колесо|копенгаген|скручив|пресс/.test(n)) return 'core';
  if (n.includes('neck')) return 'neck';
  // P1-5: ротация раньше хвата — battle_rope (маркер 'battle') больше не уходит в grip
  if (
    n.includes('landmine') ||
    n.includes('pallof') ||
    n.includes('med_ball') ||
    n.includes('sledge') ||
    n.includes('battle')
  )
    return 'rotational';
  if (
    n.includes('grip') ||
    n.includes('pinch') ||
    n.includes('wrist') ||
    n.includes('farmer') ||
    n.includes('towel') ||
    n.includes('rope')
  )
    return 'grip';
  if (
    n.includes('squat') ||
    n.includes('lunge') ||
    n.includes('rdl') ||
    n.includes('trap_bar') ||
    n.includes('nordic') ||
    n.includes('step_up')
  )
    return 'legs';
  if (n.includes('bench') || n.includes('ohp') || n.includes('push_press') || n.includes('landmine_press'))
    return 'push';
  if (n.includes('row') || n.includes('pullup') || n.includes('pull') || n.includes('face_pull')) return 'pull';
  if (n.includes('deadbug') || n.includes('hollow') || n.includes('plank') || n.includes('ab_wheel')) return 'core';
  return null;
}

/** Э1.4: группа упражнения для дневниковой авторегуляции (публичный канон). */
export function combatDiaryGroupFor(nameOrId: string): string | null {
  return groupForExercise(nameOrId);
}

export function buildDiaryTrendCB(logs: any[]): DiaryTrendCB[] | null {
  if (!Array.isArray(logs) || logs.length === 0) return null;
  const now = Date.now();
  const dayMs = 24 * 3600 * 1000;
  const groups = ['neck', 'grip', 'legs', 'push', 'pull', 'rotational', 'core'] as const;
  const out: DiaryTrendCB[] = [];
  for (const g of groups) {
    const recent: number[] = [];
    const prev: number[] = [];
    for (const e of logs) {
      const nid: string = String(e.exerciseId || e.exerciseName || e.name || '').toLowerCase();
      const key = groupForExercise(nid);
      if (key !== g) continue;
      if (!Array.isArray(e.sets) || e.sets.length === 0) continue;
      const d = String(e.date || '');
      const t = new Date(d).getTime();
      if (!Number.isFinite(t)) continue;
      const maxE1 = Math.max(
        ...(e.sets as any[]).map((s: any) => {
          const w = Number(s.weight ?? s.weightKg) || 0;
          const r = Number(s.reps) || 0;
          const hold = Number(s.holdSec ?? s.holdSeconds ?? s.timeSec ?? s.durationSec ?? s.seconds ?? 0);
          const effHold =
            hold > 0
              ? hold
              : typeof s.reps === 'string' && String(s.reps).includes('с')
                ? Number(String(s.reps).replace(/\D/g, '')) || r
                : r;
          // без веса: изометрия/удержание скорит по времени для ВСЕХ групп
          // (раньше только grip/neck — планки/лодочки давали 0 и core-тренда не было);
          // pinch/farmer: вес = r/время ×10 как условный тоннаж; если есть hold, то hold*5
          if (w === 0) {
            if (effHold > 60) return Math.round(effHold * 0.5); // секунды → очки
            if (effHold > 0) return effHold * 10;
            return r * 10;
          }
          // для динамической шеи/грипа с весом — Epley с поправкой на время удержания
          if ((g === 'grip' || g === 'neck') && effHold > 0 && hold > 0)
            return epley(w, Math.min(12, Math.round(hold / 5)));
          return epley(w, r);
        }),
      );
      if (!maxE1 || maxE1 <= 0) continue;
      const diff = now - t;
      if (diff >= 0 && diff <= 28 * dayMs) recent.push(maxE1);
      else if (diff > 28 * dayMs && diff <= 56 * dayMs) prev.push(maxE1);
    }
    if (recent.length && prev.length) {
      const maxR = Math.max(...recent);
      const maxP = Math.max(...prev);
      if (maxP > 0) {
        const changePct = Math.round(((maxR - maxP) / maxP) * 100 * 10) / 10;
        out.push({ group: g, changePct, recentMax: Math.round(maxR), prevMax: Math.round(maxP) });
      }
    }
  }
  return out.length ? out : null;
}

export function gripIsometricVolume(ex: any): number {
  // для carry/pinch: объём = вес × время (или reps×10)
  const w = Number(ex.weight) || 0;
  const r = Number(ex.reps) || 0;
  const hold = Number(ex.holdSec ?? 0);
  if (w > 0 && hold > 0) return Math.round(w * hold);
  if (w > 0) return epley(w, r);
  return r * 10;
}

/**
 * P0-8: живой дневник силы пишет `he_workout_log_v2` (WorkoutSession[]:
 * {date, exercises:[{exerciseId, exerciseName, sets:[{weightKg, reps, velocityMs}]}]}),
 * а легаси-ключи читались первыми. Плюс аддитивная нормализация: `weightKg`→`weight`,
 * `holdSeconds/holdSec/timeSec`→`holdSec` — потребители читают единый контракт.
 */
export function flattenDiaryLogsCB(raw: unknown): any[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const out: any[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    if (Array.isArray((item as any).exercises)) {
      const sess: any = item;
      for (const ex of sess.exercises) {
        const sets = Array.isArray(ex?.sets) ? ex.sets : Array.isArray(ex?.workSets) ? ex.workSets : [];
        if (!sets.length) continue;
        out.push({
          date: sess.date,
          exerciseId: ex.exerciseId || ex.id,
          exerciseName: ex.exerciseName || ex.name,
          sets: sets.map(normalizeDiarySet),
        });
      }
    } else if (Array.isArray((item as any).sets)) {
      out.push({ ...(item as any), sets: (item as any).sets.map(normalizeDiarySet) });
    }
  }
  return out;
}

function normalizeDiarySet(s: any): any {
  if (!s || typeof s !== 'object') return s;
  const weight = s.weight != null ? s.weight : s.weightKg;
  const holdSec = s.holdSec ?? s.holdSeconds ?? s.timeSec ?? s.durationSec ?? s.seconds;
  return { ...s, weight, ...(holdSec != null ? { holdSec } : {}) };
}

export function loadDiaryLogsCB(): any[] {
  try {
    // P0-8: живой ключ первым (прецедент hub-diary.engine)
    const keys = [
      'he_workout_log_v2',
      'he_workout_log',
      'he_training_log',
      'he_workout_history',
      'he_srpe_sessions',
      'he_combined_log',
      'he_strength_log',
      'he_combat_log',
      'he_training_log_v2',
    ];
    for (const key of keys) {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
      if (!raw) continue;
      const arr = JSON.parse(raw);
      const flat = flattenDiaryLogsCB(arr);
      if (flat.length) return flat;
    }
    try {
      const idbMirror = typeof localStorage !== 'undefined' ? localStorage.getItem('he_idb_training_log') : null;
      if (idbMirror) {
        const arr = JSON.parse(idbMirror);
        const flat = flattenDiaryLogsCB(arr);
        if (flat.length) return flat;
      }
    } catch {}
  } catch {}
  return [];
}

export async function loadDiaryLogsCBAsync(): Promise<any[]> {
  // Пробуем IndexedDB (реальный дневник силы — idb:training_log/workout_log), fallback на LS
  try {
    const { db } = await import('../../core/db');
    try {
      await db.init();
    } catch {}
    const out: any[] = [];
    for (const store of ['training_log', 'workout_log'] as const) {
      try {
        const recs: any[] = await db.getAll(store);
        if (Array.isArray(recs) && recs.length) {
          for (const r of recs) {
            if (r?.exercises && Array.isArray(r.exercises)) {
              // workout session → разворачиваем каждое упражнение в отдельный лог-энтри
              for (const ex of r.exercises) {
                const sets = ex.sets || ex.workSets || [];
                if (!Array.isArray(sets) || sets.length === 0) continue;
                out.push({
                  date: r.date,
                  exerciseId: ex.id || ex.exerciseId,
                  exerciseName: ex.name || ex.exerciseName,
                  sets: sets.map(normalizeDiarySet),
                });
              }
            } else if (r?.exerciseId || r?.exerciseName) {
              // flat entry
              if (Array.isArray(r.sets) && r.sets.length) out.push({ ...r, sets: r.sets.map(normalizeDiarySet) });
            } else if (r?.date && r?.sets) {
              out.push({ ...r, sets: Array.isArray(r.sets) ? r.sets.map(normalizeDiarySet) : r.sets });
            }
          }
        }
      } catch {}
    }
    if (out.length) return out;
  } catch {}
  return loadDiaryLogsCB();
}

export function getDiaryTrendCB(): DiaryTrendCB[] | null {
  const logs = loadDiaryLogsCB();
  return buildDiaryTrendCB(logs);
}

export async function getDiaryTrendCBAsync(): Promise<DiaryTrendCB[] | null> {
  const logs = await loadDiaryLogsCBAsync();
  return buildDiaryTrendCB(logs);
}

// ── P6: per-exercise индекс (порт bb-progression-feedback buildLastResultIndex):
// лучший e1RM за 28д по каждому упражнению. Мезоцикл читает его для покрытия,
// веса не меняет (без выдуманной математики — только покрытие + summary). ──
export interface CombatLastResultEntry {
  exerciseId: string;
  e1rm: number;
  date: string;
  sets: number;
}

function epleyForEntry(weight: number, reps: number): number {
  return weight * (1 + reps / 30);
}

/** Лучший e1RM за последние 28 дней по каждому exerciseId (Epley; записи старше — игнор). */
export function combatLastResultIndex(logs: any[]): Record<string, CombatLastResultEntry> {
  const out: Record<string, CombatLastResultEntry> = {};
  if (!Array.isArray(logs) || logs.length === 0) return out;
  const now = Date.now();
  const dayMs = 24 * 3600 * 1000;
  for (const e of logs) {
    const id = String(e.exerciseId || e.exerciseName || e.name || '').toLowerCase();
    if (!id || !Array.isArray(e.sets) || e.sets.length === 0) continue;
    const t = new Date(String(e.date || '')).getTime();
    if (!Number.isFinite(t) || now - t < 0 || now - t > 28 * dayMs) continue;
    let best = 0;
    for (const s of e.sets as any[]) {
      const w = Number(s.weight ?? s.weightKg) || 0;
      const r = Number(s.reps) || 0;
      if (w > 0 && r > 0) best = Math.max(best, epleyForEntry(w, r));
    }
    if (best <= 0) continue;
    const prev = out[id];
    if (!prev || best > prev.e1rm) {
      out[id] = {
        exerciseId: id,
        e1rm: Math.round(best * 10) / 10,
        date: String(e.date || '').slice(0, 10),
        sets: (e.sets as any[]).length,
      };
    }
  }
  return out;
}

// ── G13: per-exercise факт прогрессии — верх рабочего диапазона при RIR<=2.
// Билдер только потребляет `topOfRange` (в снимок/id не пишется), поэтому
// решение «пора +шаг» принимается здесь, по дневнику и диапазону плана. ──
export interface CombatFactProgressEntry {
  lastWeight: number;
  lastReps: number;
  lastRir: number;
  date: string;
  topOfRange: boolean;
}

/** `lo-hi` из reps плана; холды/время (`30с`, `20-30с/сторону`) — не диапазон повторов. */
function parseCombatRepsRangeCB(reps: unknown): [number, number] | null {
  if (typeof reps !== 'string') return null;
  const m = reps.trim().match(/^(\d+)\s*[-–—]\s*(\d+)$/);
  if (!m) return null;
  const lo = Number(m[1]);
  const hi = Number(m[2]);
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo <= 0 || hi <= 0 || hi < lo) return null;
  return [lo, hi];
}

/**
 * Лучший сет дня: максимальные повторы при RIR<=2; если таких нет — максимальные
 * повторы. При равных повторах выигрывает больший вес (топ-сет, не бэкофф) —
 * `lastWeight` всегда относится к выбранному сету и служит якорем прогрессии.
 * `rirMissing: true` — оценку не вводили (ноль-заполнитель): такой сет не
 * считается RIR<=2 и не даёт topOfRange, но вес/повторы остаются якорем факта.
 */
function bestFactSetCB(sets: any[]): { weight: number; reps: number; rir: number | null } | null {
  const valid: { weight: number; reps: number; rir: number | null; rirMissing: boolean }[] = [];
  for (const s of sets) {
    const weight = Number(s?.weight ?? s?.weightKg) || 0;
    const reps = Number(s?.reps) || 0;
    const rirMissing = (s as any)?.rirMissing === true;
    const rawRir = (s as any)?.rir;
    const rir = rirMissing ? null : rawRir == null ? null : Number(rawRir);
    if (weight <= 0 || reps <= 0) continue;
    valid.push({ weight, reps, rir: rir != null && Number.isFinite(rir) ? rir : null, rirMissing });
  }
  if (!valid.length) return null;
  const atRir2 = valid.filter((s) => !s.rirMissing && s.rir != null && s.rir <= 2);
  const pool = atRir2.length ? atRir2 : valid;
  pool.sort((a, b) => b.reps - a.reps || b.weight - a.weight);
  return pool[0];
}

/**
 * G13: факт по упражнению за 28 дней — последняя дата, лучший сет, topOfRange.
 * `topOfRange` = повторы лучшего сета >= верхней границы `reps` упражнения в плане
 * И RIR <= 2 (нет RIR — не верх). Нет плана/логов/диапазона — пусто.
 */
export function combatFactProgress(
  plan: CombatPlan | null,
  logs: unknown[],
): NonNullable<CombatInput['diaryFactProgress']> {
  const out: NonNullable<CombatInput['diaryFactProgress']> = {};
  if (!plan || !Array.isArray(plan.weeksData) || !Array.isArray(logs) || logs.length === 0) return out;
  // Диапазон повторов — первое вхождение упражнения в план (рабочий диапазон цикла).
  // Ключ — канонический id плана, но матчим и по русскому имени: плеер пишет
  // отображаемое имя («Жим лёжа»), а не id каталога.
  const ranges = new Map<string, [number, number]>();
  const aliasToId = new Map<string, string>();
  const norm = (v: unknown): string =>
    String(v ?? '')
      .trim()
      .toLowerCase();
  for (const wk of plan.weeksData) {
    for (const sess of wk?.sessions || []) {
      for (const ex of sess?.exercises || []) {
        const rawId = String(ex?.id || '').trim();
        const id = rawId.toLowerCase();
        if (!id || ranges.has(id)) continue;
        const range = parseCombatRepsRangeCB(ex?.reps);
        if (!range) continue;
        ranges.set(id, range);
        for (const alias of [id, norm(ex?.name), norm(cbExerciseName(rawId))]) if (alias) aliasToId.set(alias, id);
      }
    }
  }
  if (!ranges.size) return out;

  const now = Date.now();
  const dayMs = 24 * 3600 * 1000;
  const flat = flattenDiaryLogsCB(logs);
  // Последняя дата в окне 28д по каждому id; записи одной даты объединяем.
  const latest = new Map<string, { date: string; t: number; sets: any[] }>();
  for (const e of flat) {
    const rawId = norm(e.exerciseId);
    const rawName = norm(e.exerciseName || e.name);
    const id = (rawId && aliasToId.get(rawId)) || (rawName && aliasToId.get(rawName)) || '';
    if (!id || !ranges.has(id) || !Array.isArray(e.sets) || e.sets.length === 0) continue;
    const t = new Date(String(e.date || '')).getTime();
    if (!Number.isFinite(t) || now - t < 0 || now - t > 28 * dayMs) continue;
    const prev = latest.get(id);
    if (!prev || t > prev.t) latest.set(id, { date: String(e.date || ''), t, sets: [...e.sets] });
    else if (t === prev.t) prev.sets.push(...e.sets);
  }

  for (const [id, rec] of latest) {
    const best = bestFactSetCB(rec.sets);
    if (!best) continue;
    const hi = ranges.get(id)![1];
    out[id] = {
      lastWeight: best.weight,
      lastReps: best.reps,
      lastRir: best.rir == null ? -1 : best.rir,
      date: rec.date.slice(0, 10),
      topOfRange: best.rir != null && best.rir <= 2 && best.reps >= hi,
    };
  }
  return out;
}
