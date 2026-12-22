/**
 * arm-live-log.engine.ts — ARM live-лог в SessionPlayer: подходы (вес/повторы/RIR/холд)
 * и боль локтя/запястья (0..10).
 *
 * Подходы сохраняются в общий дневник через workout-logger (он же читает
 * loadHubDiarySessions → план↔факт / замкнутый цикл). Боль — health-ключ
 * `he_arm_live_pain_v1` под явным согласием ARM (armConsentGranted).
 * Никаких медицинских выводов: только сохранённые пользователем числа.
 */
import { localIsoDate, isIsoDate } from '../../core/local-date';
import { armConsentGranted } from './arm-consent';
import {
  startSession,
  addExerciseToSession,
  logSet,
  finishSessionWithSave,
  loadSessions,
  recomputeExerciseTotals,
  recomputeSessionTotals,
  deleteSession,
} from '../workout-logger.engine';

export const ARM_LIVE_PAIN_KEY = 'he_arm_live_pain_v1';
export const ARM_LIVE_PAIN_CAP = 60;

export interface ArmLivePainEntry {
  id: string;
  dateIso: string;
  week?: number;
  dayLabel?: string;
  elbowPain010?: number;
  wristPain010?: number;
  note?: string;
}

export interface ArmLiveSetInput {
  exerciseName: string;
  muscleGroup?: string;
  sets: Array<{ weightKg: number; reps: number; rir?: number; holdSec?: number }>;
}

export interface ArmLiveLogInput {
  weekNumber?: number;
  focus?: string;
  note?: string;
  dateIso?: string;
  dayLabel?: string;
  exercises: ArmLiveSetInput[];
  elbowPain010?: number;
  wristPain010?: number;
}

export interface ArmLiveLogResult {
  ok: boolean;
  saved: boolean;
  sessionId?: string;
  setsLogged: number;
  skippedSets: number;
  painSaved: boolean;
  errors: string[];
}

function clampInt(v: unknown, min: number, max: number): number | undefined {
  if (v === null || v === undefined || v === '') return undefined;
  const n = Number(v);
  if (!Number.isFinite(n)) return undefined;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function cleanPain(raw: any): ArmLivePainEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.id !== 'string' || !raw.id.trim()) return null;
  const dateIso = typeof raw.dateIso === 'string' && isIsoDate(raw.dateIso) ? raw.dateIso : '';
  if (!dateIso) return null;
  const elbow = clampInt(raw.elbowPain010, 0, 10);
  const wrist = clampInt(raw.wristPain010, 0, 10);
  if (elbow === undefined && wrist === undefined) return null;
  return {
    id: raw.id.trim().slice(0, 80),
    dateIso,
    ...(Number.isFinite(Number(raw.week)) && Number(raw.week) > 0 ? { week: Math.round(Number(raw.week)) } : {}),
    ...(typeof raw.dayLabel === 'string' && raw.dayLabel.trim() ? { dayLabel: raw.dayLabel.trim().slice(0, 120) } : {}),
    ...(elbow !== undefined ? { elbowPain010: elbow } : {}),
    ...(wrist !== undefined ? { wristPain010: wrist } : {}),
    ...(typeof raw.note === 'string' && raw.note.trim() ? { note: raw.note.trim().slice(0, 240) } : {}),
  };
}

/** Загрузка live-боли: только при согласии ARM, новейшие первыми, кап 60. */
export function loadArmLivePain(): ArmLivePainEntry[] {
  if (!armConsentGranted()) return [];
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(ARM_LIVE_PAIN_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(arr)) return [];
    return arr
      .map(cleanPain)
      .filter((x): x is ArmLivePainEntry => !!x)
      .sort((a, b) => (a.dateIso < b.dateIso ? 1 : -1))
      .slice(0, ARM_LIVE_PAIN_CAP);
  } catch {
    return [];
  }
}

export function saveArmLivePain(entry: ArmLivePainEntry): ArmLivePainEntry[] {
  if (!armConsentGranted()) return [];
  const clean = cleanPain(entry);
  if (!clean) return [];
  try {
    if (typeof localStorage === 'undefined') return [];
    const prev = loadArmLivePain();
    const old = prev.find((e) => e.id === clean.id);
    // Повторное сохранение того же id (день/неделя/день-плана) мержит поля:
    // запись только локтя не затирает ранее сохранённое запястье и наоборот.
    const merged = cleanPain({
      ...(old || {}),
      ...clean,
      elbowPain010: clean.elbowPain010 ?? old?.elbowPain010,
      wristPain010: clean.wristPain010 ?? old?.wristPain010,
      note: clean.note ?? old?.note,
    });
    if (!merged) return [];
    const next = [merged, ...prev.filter((e) => e.id !== clean.id)]
      .sort((a, b) => (a.dateIso < b.dateIso ? 1 : -1))
      .slice(0, ARM_LIVE_PAIN_CAP);
    localStorage.setItem(ARM_LIVE_PAIN_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}

/** Последние значения боли (для баннера/подсказки). Боль ≥7 — флаг внимания, не диагноз. */
export function armLivePainSummary(entries?: ArmLivePainEntry[] | null): {
  entries: ArmLivePainEntry[];
  lastElbow: number | null;
  lastWrist: number | null;
  highPain: boolean;
} {
  const list = Array.isArray(entries) ? entries : loadArmLivePain();
  const lastElbow = list.find((e) => typeof e.elbowPain010 === 'number')?.elbowPain010 ?? null;
  const lastWrist = list.find((e) => typeof e.wristPain010 === 'number')?.wristPain010 ?? null;
  return {
    entries: list,
    lastElbow,
    lastWrist,
    highPain: (lastElbow ?? 0) >= 7 || (lastWrist ?? 0) >= 7,
  };
}

function liveLogSlug(s: unknown): string {
  return String(s ?? '')
    .toLowerCase()
    .replace(/[^a-zа-я0-9]+/gi, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 30);
}

/**
 * Сохраняет live-лог ARM в общий дневник (`he_workout_log_v2`, workout-logger)
 * и (при согласии) боль локтя/запястья. Возвращает честный результат: сколько
 * сетов легло, сколько отклонено.
 *
 * Идемпотентность: sessionId детерминирован от даты/недели/дня плана — повторное
 * сохранение дозаписывает подходы в ту же сессию, а не плодит дубли.
 * Подходы с весом 0 (собственный вес / изометрия с холдом) сохраняются как bodyweight.
 */
/**
 * Поглощает ранее сохранённые live-лог сессии того же дня/фокуса в сессию
 * SessionPlayer перед её завершением — чтобы один день не давал две тренировки
 * в дневнике (обратный порядок: live-лог сохранён раньше плеера).
 * Возвращает новый объект сессии и id поглощённых записей (их нужно удалить после
 * успешного сохранения через `dropAbsorbedArmLiveSessions`).
 */
export function absorbArmLiveLogIntoSession(session: any): { session: any; absorbedIds: string[] } {
  try {
    if (!session || typeof session !== 'object') return { session, absorbedIds: [] };
    const date = String(session.date || '');
    const focus = String(session.focus || '');
    const pending = loadSessions().filter(
      (s: any) =>
        typeof s?.sessionId === 'string' &&
        s.sessionId.startsWith('armlive_') &&
        s.sessionId !== session.sessionId &&
        String(s.date || '') === date &&
        String(s.focus || '') === focus,
    );
    if (!pending.length) return { session, absorbedIds: [] };
    const merged: any = JSON.parse(JSON.stringify(session));
    merged.exercises = Array.isArray(merged.exercises) ? merged.exercises : [];
    const absorbedIds: string[] = [];
    for (const p of pending) {
      let hasAny = false;
      for (const pex of Array.isArray(p.exercises) ? p.exercises : []) {
        const sets = (Array.isArray(pex.sets) ? pex.sets : []).filter((st: any) => st && typeof st === 'object');
        if (!sets.length) continue;
        const nameKey = (v: unknown) =>
          String(v ?? '')
            .trim()
            .toLowerCase();
        let target = merged.exercises.find((e: any) => nameKey(e.exerciseName) === nameKey(pex.exerciseName));
        if (!target) {
          target = {
            exerciseId: pex.exerciseId,
            exerciseName: pex.exerciseName,
            pattern: pex.pattern || 'arm',
            muscleGroup: pex.muscleGroup || 'arm',
            order: merged.exercises.length + 1,
            sets: [],
            totalVolume: 0,
            best1RM: 0,
            avgRPE: 0,
          };
          merged.exercises.push(target);
        }
        let maxNum = Math.max(0, ...((target.sets || []) as any[]).map((st) => Number(st?.setNumber) || 0));
        for (const st of sets) {
          target.sets.push({ ...st, setNumber: ++maxNum });
          hasAny = true;
        }
        target.sets = target.sets.slice().sort((a: any, b: any) => Number(a.setNumber) - Number(b.setNumber));
        const idx = merged.exercises.indexOf(target);
        merged.exercises[idx] = recomputeExerciseTotals(target);
      }
      if (hasAny) absorbedIds.push(String(p.sessionId));
    }
    if (!absorbedIds.length) return { session, absorbedIds: [] };
    return { session: recomputeSessionTotals(merged, merged.exercises), absorbedIds };
  } catch {
    return { session, absorbedIds: [] };
  }
}

/** Удалить поглощённые live-лог сессии после успешного сохранения объединённой. */
export function dropAbsorbedArmLiveSessions(ids: string[]): void {
  for (const id of Array.isArray(ids) ? ids : []) {
    try {
      if (id) deleteSession(id);
    } catch {
      /* noop: не теряем основную сессию из-за сбоя очистки */
    }
  }
}

export function saveArmLiveLogToDiary(input: ArmLiveLogInput): ArmLiveLogResult {
  const errors: string[] = [];
  const exercises = Array.isArray(input?.exercises) ? input.exercises : [];
  const today = typeof input?.dateIso === 'string' && isIsoDate(input.dateIso) ? input.dateIso : localIsoDate();
  const weekNumber = Math.max(1, Math.round(Number(input?.weekNumber) || 1));
  const dayKey = liveLogSlug(input?.dayLabel || input?.focus || 'arm') || 'arm';
  const sessionId = `armlive_${today}_w${weekNumber}_${dayKey}`;
  const focusLabel = String(input?.focus || 'ARM');
  let session: any;
  let existingSession: any = null;
  try {
    const sessions = loadSessions();
    existingSession =
      sessions.find((s) => s.sessionId === sessionId) ||
      // Если в этот же день уже сохранена ARM-тренировка из SessionPlayer с тем же
      // фокусом — дозаписываем подходы в неё, а не создаём дубль дневника.
      sessions.find((s) => s.date === today && String(s.focus || '') === focusLabel) ||
      null;
    if (existingSession) session = JSON.parse(JSON.stringify(existingSession));
  } catch {
    session = null;
  }
  if (!session) {
    session = { ...startSession(focusLabel, weekNumber), date: today };
  } else {
    session.sessionId = existingSession.sessionId;
  }
  if (!existingSession) session.sessionId = sessionId;
  let setsLogged = 0;
  let skippedSets = 0;
  for (const ex of exercises) {
    const name = String(ex?.exerciseName || '').trim();
    if (!name) continue;
    const rawSets = Array.isArray(ex.sets) ? ex.sets : [];
    const validSets: Array<{ weightKg: number; reps: number; rir?: number; holdSec?: number }> = [];
    for (const st of rawSets) {
      const w = Number(st?.weightKg);
      const rawReps = Number(st?.reps);
      const holdCandidate =
        st?.holdSec != null && Number.isFinite(Number(st.holdSec)) && Number(st.holdSec) >= 1
          ? Math.round(Math.min(600, Number(st.holdSec)))
          : undefined;
      if (!Number.isFinite(w) || w < 0 || w > 500) continue;
      if (!Number.isFinite(rawReps) || rawReps < 0 || rawReps > 100) continue;
      let reps = Math.round(rawReps);
      if (reps <= 0) {
        // Изометрия/холд без повторов: 1 условное повторение + holdSec (объём 0 при весе 0).
        if (holdCandidate && w === 0) reps = 1;
        else continue;
      }
      validSets.push({
        weightKg: w,
        reps,
        ...(st.rir !== undefined && st.rir !== null && (st.rir as unknown) !== '' && Number.isFinite(Number(st.rir))
          ? { rir: Number(st.rir) }
          : {}),
        ...(holdCandidate != null ? { holdSec: holdCandidate } : {}),
      });
    }
    skippedSets += rawSets.length - validSets.length;
    if (!validSets.length) continue;
    let exIdx = (session.exercises || []).findIndex(
      (e: any) =>
        String(e?.exerciseName || '')
          .trim()
          .toLowerCase() === name.toLowerCase(),
    );
    if (exIdx < 0) {
      session = addExerciseToSession(session, {
        id: `arm_${liveLogSlug(name) || 'ex'}`,
        name,
        pattern: 'arm',
        muscleGroup: String(ex.muscleGroup || 'arm'),
      });
      exIdx = session.exercises.length - 1;
    }
    let setNumber = Math.max(
      0,
      ...((session.exercises[exIdx]?.sets || []) as any[]).map((s) => Number(s?.setNumber) || 0),
    );
    for (const st of validSets) {
      const hasRir = st.rir !== undefined;
      const rir = hasRir ? Math.max(0, Math.min(10, Math.round(Number(st.rir)))) : 0;
      const rpe = hasRir ? Math.max(0, Math.min(10, 10 - rir)) : 0;
      const res = logSet(session, exIdx, {
        setNumber: ++setNumber,
        weightKg: st.weightKg,
        reps: st.reps,
        rpe,
        rir,
        ...(hasRir ? {} : { rirMissing: true }),
        ...(st.holdSec != null ? { holdSec: st.holdSec } : {}),
        ...(st.weightKg <= 0 ? { bodyweight: true } : {}),
        notes: '',
      });
      if (res.success) {
        session = res.session;
        setsLogged += 1;
      } else {
        skippedSets += 1;
        if (res.reason) errors.push(res.reason);
      }
    }
  }

  let painSaved = false;
  const elbow = clampInt(input?.elbowPain010, 0, 10);
  const wrist = clampInt(input?.wristPain010, 0, 10);
  if ((elbow !== undefined || wrist !== undefined) && armConsentGranted()) {
    const saved = saveArmLivePain({
      id: `pain_${today}_${weekNumber}_${String(input?.dayLabel || input?.focus || 'arm').slice(0, 20)}`,
      dateIso: today,
      week: weekNumber,
      dayLabel: input?.dayLabel || input?.focus,
      ...(elbow !== undefined ? { elbowPain010: elbow } : {}),
      ...(wrist !== undefined ? { wristPain010: wrist } : {}),
      ...(input?.note ? { note: input.note } : {}),
    });
    painSaved = saved.length > 0;
    if (!painSaved) errors.push('Боль не сохранена (Storage).');
  } else if ((elbow !== undefined || wrist !== undefined) && !armConsentGranted()) {
    errors.push('Боль не сохранена: нужно согласие ARM на health-данные.');
  }

  if (setsLogged === 0) {
    return { ok: false, saved: false, setsLogged: 0, skippedSets, painSaved, errors };
  }
  const note = existingSession
    ? String(existingSession.notes || '')
    : [focusLabel, String(input?.dayLabel || '')].filter(Boolean).join(' · ');
  // Существующую сессию (из SessionPlayer) не перетираем нулевой длительностью.
  const durationOverride = existingSession ? Math.max(0, Number(existingSession.durationMin) || 0) : 0;
  const finished = finishSessionWithSave(session, note, durationOverride);
  return {
    ok: finished.saved,
    saved: finished.saved,
    sessionId: finished.session.sessionId,
    setsLogged,
    skippedSets,
    painSaved,
    errors: finished.saved ? errors : [...errors, 'Не удалось записать тренировку в дневник.'],
  };
}
