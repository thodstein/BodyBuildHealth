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
  isWarmupWorkoutSet,
} from '../workout-logger.engine';
import { epley1RM } from '../e1rm';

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
function isoDayDistance(a: string, b: string): number {
  if (!isIsoDate(a) || !isIsoDate(b)) return Infinity;
  const parse = (s: string) => {
    const [y, m, d] = s.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.abs(parse(a) - parse(b)) / 86400000;
}

/** Метаданные из детерминированного id live-лог сессии: `armlive_<date>_w<week>_<dayKey>`. */
function liveLogSessionMeta(sessionId: unknown): { date: string; week: number; dayKey: string } | null {
  const m = /^armlive_(\d{4}-\d{2}-\d{2})_w(\d+)_(.+)$/.exec(String(sessionId || ''));
  if (!m) return null;
  return { date: m[1], week: Math.max(1, Number(m[2]) || 1), dayKey: m[3] };
}

/**
 * Последовательный пересчёт `isPR` для упражнения (то же правило, что в `logSet`):
 * первый рабочий сет не PR; каждый следующий — PR только если e1RM строго выше
 * максимума предыдущих рабочих сетов (разминочные/bodyweight не участвуют).
 */
function recomputeExercisePrFlags(ex: any): void {
  if (!ex || typeof ex !== 'object') return;
  const sets = (Array.isArray(ex.sets) ? ex.sets : [])
    .slice()
    .sort((a: any, b: any) => Number(a?.setNumber) - Number(b?.setNumber));
  let maxE1RM = 0;
  for (const st of sets) {
    if (!st || typeof st !== 'object') continue;
    const w = Number(st.weightKg) || 0;
    const r = Number(st.reps) || 0;
    if (isWarmupWorkoutSet(st) || st.bodyweight === true || w <= 0 || r <= 0) {
      st.isPR = false;
      continue;
    }
    const e1 = epley1RM(w, r);
    st.isPR = maxE1RM > 0 && e1 > maxE1RM;
    if (e1 > maxE1RM) maxE1RM = e1;
  }
  ex.sets = sets;
}

/**
 * Поглощает ранее сохранённые live-лог сессии того же дня/недели в сессию
 * SessionPlayer перед её завершением — чтобы один день не давал две тренировки
 * в дневнике (обратный порядок: live-лог сохранён раньше плеера).
 * Ключ матчинга: неделя + день плана (`armDayKey`/суффикс sessionId) + дата (±1 день,
 * чтобы переход через полночь не оставлял дубль). `focus` — только фаза, поэтому
 * по нему одному разные дни недели не смешиваются.
 * Возвращает новый объект сессии и id поглощённых записей (их нужно удалить после
 * успешного сохранения через `dropAbsorbedArmLiveSessions`).
 */
export function absorbArmLiveLogIntoSession(
  session: any,
  opts: { dayLabel?: string } = {},
): { session: any; absorbedIds: string[] } {
  try {
    if (!session || typeof session !== 'object') return { session, absorbedIds: [] };
    const sessionDate = String(session.date || '');
    const sessionWeek = Math.round(Number(session.weekNumber) || 0);
    const sessionDayKey = opts.dayLabel ? liveLogSlug(opts.dayLabel) : '';
    const pending = loadSessions().filter((s: any) => {
      if (typeof s?.sessionId !== 'string' || !s.sessionId.startsWith('armlive_')) return false;
      if (s.sessionId === session.sessionId) return false;
      const meta = liveLogSessionMeta(s.sessionId);
      const sDayKey = String(s.armDayKey || meta?.dayKey || '');
      const sWeek = Math.round(Number(s.armWeek ?? meta?.week ?? 0) || 0);
      if (
        sessionDate &&
        String(s.date || '') !== sessionDate &&
        isoDayDistance(String(s.date || ''), sessionDate) > 1
      ) {
        return false;
      }
      if (sessionWeek > 0 && sWeek > 0 && sWeek !== sessionWeek) return false;
      if (sessionDayKey) return sDayKey === sessionDayKey;
      // Без dayLabel (legacy-вызов): только точная дата и фокус — без склейки дней.
      return String(s.date || '') === sessionDate && String(s.focus || '') === String(session.focus || '');
    });
    if (!pending.length) return { session, absorbedIds: [] };
    const merged: any = JSON.parse(JSON.stringify(session));
    merged.exercises = Array.isArray(merged.exercises) ? merged.exercises : [];
    if (sessionDayKey) merged.armDayKey = sessionDayKey;
    if (sessionWeek > 0) merged.armWeek = sessionWeek;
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
        recomputeExercisePrFlags(target);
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

/**
 * Удалить поглощённые live-лог сессии после успешного сохранения объединённой.
 * Проверяет фактическое исчезновение записей (сбой записи Storage не должен
 * молча оставлять дубль дневника); возвращает removed/failed для честного отчёта.
 */
export function dropAbsorbedArmLiveSessions(ids: string[]): { removed: string[]; failed: string[] } {
  const list = Array.isArray(ids) ? ids.filter((id) => typeof id === 'string' && id) : [];
  for (const id of list) {
    try {
      deleteSession(id);
    } catch {
      /* проверим фактическое состояние ниже */
    }
  }
  let remaining = new Set<string>();
  try {
    remaining = new Set(loadSessions().map((s) => s.sessionId));
  } catch {
    remaining = new Set<string>();
  }
  const removed = list.filter((id) => !remaining.has(id));
  const failed = list.filter((id) => remaining.has(id));
  return { removed, failed };
}

/**
 * Завершение ARM-сессии из SessionPlayer: поглощает ранее сохранённые live-лог
 * подходы (если есть), сохраняет объединённую сессию и только при `saved` удаляет
 * поглощённые записи. Возвращает результат finishSessionWithSave + отчёт очистки.
 */
export function finishArmSessionWithLiveLog(
  session: any,
  noteText: string,
  durationOverride?: number,
  dayLabel = '',
): ReturnType<typeof finishSessionWithSave> & {
  absorbedIds: string[];
  removedIds: string[];
  cleanupFailed: string[];
} {
  const merged = absorbArmLiveLogIntoSession(session, { dayLabel });
  const result = finishSessionWithSave(merged.session, noteText, durationOverride);
  let cleanup: { removed: string[]; failed: string[] } = { removed: [], failed: [] };
  if (result.saved) cleanup = dropAbsorbedArmLiveSessions(merged.absorbedIds);
  return {
    ...result,
    absorbedIds: merged.absorbedIds,
    removedIds: cleanup.removed,
    cleanupFailed: cleanup.failed,
  };
}

export function saveArmLiveLogToDiary(input: ArmLiveLogInput): ArmLiveLogResult {
  const errors: string[] = [];
  const exercises = Array.isArray(input?.exercises) ? input.exercises : [];
  const today = typeof input?.dateIso === 'string' && isIsoDate(input.dateIso) ? input.dateIso : localIsoDate();
  const weekNumber = Math.max(1, Math.round(Number(input?.weekNumber) || 1));
  const dayLabel = String(input?.dayLabel || '').trim();
  const dayKey = liveLogSlug(dayLabel || input?.focus || 'arm') || 'arm';
  const sessionId = `armlive_${today}_w${weekNumber}_${dayKey}`;
  const focusLabel = String(input?.focus || 'ARM');
  let session: any;
  let existingSession: any = null;
  try {
    const sessions = loadSessions();
    existingSession =
      sessions.find((s) => s.sessionId === sessionId) ||
      // Та же live-лог сессия (день/неделя), в т.ч. начатая до полуночи (±1 день).
      sessions.find((s) => {
        if (typeof s?.sessionId !== 'string' || !s.sessionId.startsWith('armlive_')) return false;
        const meta = liveLogSessionMeta(s.sessionId);
        const sDayKey = String((s as any).armDayKey || meta?.dayKey || '');
        const sWeek = Math.round(Number((s as any).armWeek ?? meta?.week ?? 0) || 0);
        return sDayKey === dayKey && sWeek === weekNumber && isoDayDistance(String(s.date || ''), today) <= 1;
      }) ||
      // Завершённая ARM-тренировка из SessionPlayer: только тот же день плана
      // (по метке/notes), неделя и дата ±1 день — фаза в focus не различает дни.
      sessions.find((s) => {
        if (typeof s?.sessionId !== 'string' || s.sessionId.startsWith('armlive_')) return false;
        if (String(s.focus || '') !== focusLabel) return false;
        const sWeek = Math.round(Number((s as any).weekNumber) || 0);
        if (sWeek > 0 && sWeek !== weekNumber) return false;
        if (isoDayDistance(String(s.date || ''), today) > 1) return false;
        if (dayLabel) {
          return String((s as any).armDayKey || '') === dayKey || String((s as any).notes || '').includes(dayLabel);
        }
        return String(s.date || '') === today;
      }) ||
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
  (session as any).armDayKey = dayKey;
  (session as any).armWeek = weekNumber;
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
