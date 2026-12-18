/**
 * manual-autoreg.engine.ts — PRO-авторегуляция для ручного конструктора.
 *
 * Фаза 4: ACWR/readiness/HRV/sleep/fatigue → topSet/volume/RIR, diary-feedback per-exercise,
 * shouldTrainToday gate, deload suggestions по ACWR/monotony/plateau.
 *
 * Обёртка над training-load + autoregulation-pro + diary-autoreg для UserProgram.
 */

import type { UserProgram, UserWeek } from '../user-program/user-program.types';
import { newId } from '../user-program/user-program.types';
import type { WorkoutLog } from '../../core/types';
import {
  toDailyLoads,
  acuteChronicRatio,
  weeklyMonotony,
  fitnessFatigue,
  type TrainingSession,
  type ACWRResult,
  type MonotonyResult,
} from '../pro/training-load.engine';
import {
  autoRegulate,
  sessionAutoRegulate,
  shouldTrainToday,
  type AutoRegInput,
  type AutoRegOutput,
} from '../pro/autoregulation-pro.engine';
import { buildDiaryAutoreg, type DiaryAutoregResult } from '../pro/diary-autoreg.engine';

/** Готовность из профиля: 0-100, HRV ratio, sleepScore. */
export interface ReadinessSignals {
  readiness: number; // 0-100
  hrvMs?: number;
  hrvBaseline?: number;
  sleepHours?: number;
  sleepQuality?: number; // 1-10
  stressLevel?: number; // 1-10
  fatigue?: number; // 0-100
  lastSessionRPE?: number;
  lastVelocityLossPct?: number;
}

/** Вычислить ACWR/monotony/banister по истории sRPE сессий. */
export function analyzeTrainingLoad(
  sessions: TrainingSession[],
  referenceDate?: string,
): {
  dailyLoads: ReturnType<typeof toDailyLoads>;
  acwr: ACWRResult;
  monotony: MonotonyResult;
  banister: ReturnType<typeof fitnessFatigue>;
} {
  const dailyLoads = toDailyLoads(sessions);
  const acwr = acuteChronicRatio(dailyLoads, referenceDate);
  const monotony = weeklyMonotony(dailyLoads, referenceDate);
  const banister = fitnessFatigue(dailyLoads);
  return { dailyLoads, acwr, monotony, banister };
}

/** Построить AutoRegInput из сигналов готовности + ACWR. */
export function buildAutoRegInput(
  signals: ReadinessSignals,
  acwr: ACWRResult,
  opts?: { plannedTopSetPct?: number; plannedRIR?: number },
): AutoRegInput {
  const hrvRatio = signals.hrvMs && signals.hrvBaseline ? signals.hrvMs / signals.hrvBaseline : undefined;
  const sleepScore =
    signals.sleepQuality != null
      ? Math.round((signals.sleepQuality / 10) * 100)
      : signals.sleepHours != null
        ? signals.sleepHours >= 7
          ? 80
          : signals.sleepHours >= 6
            ? 60
            : 40
        : undefined;
  return {
    readiness: signals.readiness ?? 70,
    acwr,
    fatigue: signals.fatigue,
    hrvRatio,
    sleepScore,
    lastSessionRPE: signals.lastSessionRPE,
    lastVelocityLossPct: signals.lastVelocityLossPct,
    plannedTopSetPct: opts?.plannedTopSetPct,
    plannedRIR: opts?.plannedRIR,
  };
}

/** Запустить авторегуляцию и вернуть вывод. */
export function runManualAutoreg(
  signals: ReadinessSignals,
  acwr: ACWRResult,
  opts?: { plannedTopSetPct?: number; plannedRIR?: number },
): AutoRegOutput {
  const input = buildAutoRegInput(signals, acwr, opts);
  return autoRegulate(input);
}

/** Детерминированная сигнатура вывода авторегуляции: повторная доставка того же
 *  AutoRegOutput не должна повторно множить вес/подходы/RIR. */
function autoregSignature(autoreg: AutoRegOutput): string {
  const round4 = (v: number): number => Math.round((Number.isFinite(v) ? v : 0) * 10000) / 10000;
  return JSON.stringify([
    round4(autoreg.topSetPctMultiplier),
    round4(autoreg.volumeMultiplier),
    round4(autoreg.rirShift),
    !!autoreg.deload,
  ]);
}

/** Применить авторегуляцию к выбранным неделям программы (volume/topSet/RIR). */
export function applyAutoregToManualProgram(
  program: UserProgram,
  fromWeek: number,
  toWeek: number,
  autoreg: AutoRegOutput,
): UserProgram {
  const weeks = program.bb?.weeks ?? (program.hybrid?.bbWeeks as UserWeek[] | undefined);
  if (!weeks) return program;
  const sig = autoregSignature(autoreg);
  const clonedWeeks = JSON.parse(JSON.stringify(weeks)) as UserWeek[];
  for (const w of clonedWeeks) {
    if (w.week < fromWeek || w.week > toWeek) continue;
    const isDeload = !!w.deload || w.phase === 'deload' || !!w.deloadApplied;
    // Делод-неделя уже прошла протокол (флаг/фаза/deloadApplied) — авторегуляция
    // не режет её объём/вес и не сдвигает RIR ни в делод-ветке, ни в обычной.
    if (isDeload) continue;
    // Неделя уже получила этот вывод — повторный вызов должен быть no-op.
    if (w.autoregApplied === sig) continue;
    for (const s of w.sessions) {
      for (const b of s.blocks) {
        // Объём: корректируем кол-во сетов
        if (autoreg.volumeMultiplier !== 1 && b.sets.length > 0) {
          const origLen = b.sets.length;
          const newLen = Math.max(1, Math.round(origLen * autoreg.volumeMultiplier));
          if (newLen < origLen) b.sets = b.sets.slice(0, newLen);
          else if (newLen > origLen) {
            const tmpl = b.sets[b.sets.length - 1];
            while (b.sets.length < newLen) b.sets.push({ ...tmpl });
          }
        }
        // Топ-сет вес + RIR
        for (const st of b.sets) {
          if (typeof st.weight === 'number' && st.weight > 0) {
            st.weight = Math.round(st.weight * autoreg.topSetPctMultiplier * 10) / 10;
          }
          if (autoreg.rirShift !== 0 || typeof st.rir === 'number') {
            const baseRir = typeof st.rir === 'number' ? st.rir : 2;
            st.rir = Math.max(0, Math.min(5, baseRir + autoreg.rirShift));
          }
        }
        // Помечаем причину в comment
        if (autoreg.decisions.length) {
          const tag = autoreg.deload ? '⭐ Deload' : autoreg.rirShift ? `🧠 RIR+${autoreg.rirShift}` : '🧠 Autoreg';
          if (!b.comment?.includes(tag)) b.comment = b.comment ? `${b.comment} · ${tag}` : tag;
        }
      }
    }
    // Deload неделя: как в insertDeloadWeek/planner-bridge-handlers — ставим все три
    // маркера, чтобы фаза/бейдж совпадали и повторный вызов не применил протокол снова.
    if (autoreg.deload) {
      w.phase = 'deload';
      w.deload = true;
      w.deloadApplied = true;
      if (w.note) w.note += ' · Deload по ACWR/усталости';
      else w.note = 'Deload по ACWR/усталости — объём снижен';
    }
    w.autoregApplied = sig;
  }
  const newProg: UserProgram = JSON.parse(JSON.stringify(program));
  if (newProg.bb) newProg.bb.weeks = clonedWeeks as UserWeek[];
  else if (newProg.hybrid) (newProg.hybrid as any).bbWeeks = clonedWeeks;
  return newProg;
}

/** Diary-feedback: per-exercise корректировки из истории. */
export function buildManualDiaryFeedback(
  program: UserProgram,
  historyWorkouts: WorkoutLog[],
): DiaryAutoregResult | null {
  const weeks = program.bb?.weeks ?? (program.hybrid?.bbWeeks as any[]) ?? [];
  if (weeks.length === 0) return null;
  // Собираем план-упражнения из первой недели (для matching)
  const firstWeek = weeks[0] as UserWeek;
  const planned = firstWeek.sessions.flatMap((s) =>
    s.blocks.map((b) => ({
      name: b.exerciseName,
      plannedWeight: (b.sets[0]?.weight as number) || 0,
      plannedReps: typeof b.sets[0]?.reps === 'number' ? (b.sets[0].reps as number) : 8,
      plannedSets: b.sets.length,
      plannedRir: (b.sets[0]?.rir as number) ?? 2,
      isMain: b.type === 'compound',
    })),
  );
  return buildDiaryAutoreg({ historyWorkouts, plannedExercises: planned });
}

/** Применить diary feedback к программе (выбранные недели). */
export function applyDiaryFeedbackToProgram(
  program: UserProgram,
  feedback: DiaryAutoregResult,
  fromWeek: number,
  toWeek: number,
): UserProgram {
  const weeks = program.bb?.weeks ?? (program.hybrid?.bbWeeks as any[]) ?? [];
  if (weeks.length === 0) return program;
  const clonedWeeks = JSON.parse(JSON.stringify(weeks)) as UserWeek[];
  for (const w of clonedWeeks) {
    if (w.week < fromWeek || w.week > toWeek) continue;
    for (const s of w.sessions) {
      for (const b of s.blocks) {
        const adj = feedback.perExercise.get(b.exerciseName);
        if (!adj || adj.source === 'fallback') continue;
        // Корректируем веса: bodyweight (0 кг), %1RM-подходы без пересчёта процента
        // и пустые наборы не получают выдуманный внешний вес / пустой блок.
        if (b.sets.length > 0) {
          const adjustedWeight =
            typeof adj.adjustedWeight === 'number' && Number.isFinite(adj.adjustedWeight) ? adj.adjustedWeight : NaN;
          const hasWeight = Number.isFinite(adjustedWeight) && adjustedWeight > 0;
          const adjustedRir =
            typeof adj.adjustedRir === 'number' && Number.isFinite(adj.adjustedRir) ? adj.adjustedRir : NaN;
          for (const st of b.sets) {
            const oldWeight = typeof st.weight === 'number' ? st.weight : 0;
            if (hasWeight && oldWeight > 0 && !b.isBodyweight) {
              // %-режим: weightMode 'pct' или legacy-сет с pctOf1RM без weightMode.
              const isPctSet =
                st.weightMode === 'pct' ||
                (st.weightMode == null && typeof st.pctOf1RM === 'number' && st.pctOf1RM > 0);
              if (isPctSet && typeof st.pctOf1RM === 'number' && st.pctOf1RM > 0) {
                // %-режим: масштабируем процент и обновляем производный вес — иначе
                // повторное применение того же фидбэка компаундило бы % (0.8→0.88→0.968).
                const scaled = (st.pctOf1RM * adjustedWeight) / oldWeight;
                st.pctOf1RM = Math.min(1.5, Math.round(scaled * 10000) / 10000);
                st.weight = adjustedWeight;
              } else if (st.weightMode !== 'pct') {
                st.weight = adjustedWeight;
              }
            }
            if (Number.isFinite(adjustedRir)) {
              st.rir = Math.max(0, Math.min(5, adjustedRir));
            }
          }
          const requestedSets =
            typeof adj.adjustedSets === 'number' && Number.isFinite(adj.adjustedSets) ? adj.adjustedSets : NaN;
          const targetSets = Number.isFinite(requestedSets) ? Math.max(1, Math.round(requestedSets)) : b.sets.length;
          if (targetSets !== b.sets.length) {
            if (targetSets < b.sets.length) b.sets = b.sets.slice(0, targetSets);
            else {
              const tmpl = b.sets[b.sets.length - 1];
              while (b.sets.length < targetSets) b.sets.push({ ...tmpl });
            }
          }
        }
        // Маркер заметки — 📓 (ранее писали слово Diary): повторный вызов не дублирует её.
        const noteText = String(b.comment || '');
        if (adj.note && !noteText.includes('📓') && !noteText.includes('Diary'))
          b.comment = b.comment ? `${b.comment} · 📓 ${adj.note}` : `📓 ${adj.note}`;
      }
    }
  }
  const newProg: UserProgram = JSON.parse(JSON.stringify(program));
  if (newProg.bb) newProg.bb.weeks = clonedWeeks as UserWeek[];
  else if (newProg.hybrid) (newProg.hybrid as any).bbWeeks = clonedWeeks;
  return newProg;
}

/** Gate shouldTrainToday для ручной программы (по readiness/HRV/ACWR). */
export function gateShouldTrainToday(signals: ReadinessSignals, acwr: ACWRResult): ReturnType<typeof shouldTrainToday> {
  const input = buildAutoRegInput(signals, acwr);
  return shouldTrainToday(input);
}

/** Предложение делода по сигналам (ACWR dangerous/caution, monotony>2, fatigue>75, VBT>40). */
export function suggestDeload(
  acwr: ACWRResult,
  monotony: MonotonyResult,
  signals: ReadinessSignals,
  plateauWarnings: string[] = [],
): { shouldDeload: boolean; reason: string; severity: 'info' | 'warning' | 'error' } {
  const reasons: string[] = [];
  let severity: 'info' | 'warning' | 'error' = 'info';
  if (acwr.zone === 'dangerous') {
    reasons.push(`ACWR ${acwr.ratio} dangerous`);
    severity = 'error';
  } else if (acwr.zone === 'caution') {
    reasons.push(`ACWR ${acwr.ratio} caution`);
    severity = 'warning';
  }
  if (monotony.monotony > 2) {
    reasons.push(`Monotony ${monotony.monotony} >2`);
    severity = severity === 'info' ? 'warning' : severity;
  }
  if ((signals.fatigue ?? 0) > 75) {
    reasons.push(`Fatigue ${signals.fatigue}>75`);
    severity = 'error';
  }
  if ((signals.lastVelocityLossPct ?? 0) > 40) {
    reasons.push(`VLoss ${signals.lastVelocityLossPct}% >40`);
    severity = 'error';
  }
  if (plateauWarnings.length > 0) {
    reasons.push(`${plateauWarnings.length} плато`);
    severity = severity === 'info' ? 'warning' : severity;
  }
  const shouldDeload = reasons.length > 0 && (severity !== 'info' || reasons.length >= 2);
  const reason = shouldDeload ? reasons.join(' · ') : 'Сигналов к делоду нет (ACWR optimal, monotony норма)';
  return { shouldDeload, reason, severity };
}

/** Вставить deload неделю после указанной недели (клонирует предыдущую с volume×0.5/RIR+2). */
export function insertDeloadWeek(program: UserProgram, afterWeek: number): UserProgram {
  const weeks = program.bb?.weeks ?? (program.hybrid?.bbWeeks as any[]) ?? [];
  const clonedWeeks = JSON.parse(JSON.stringify(weeks)) as UserWeek[];
  const idx = clonedWeeks.findIndex((w) => w.week === afterWeek);
  if (idx < 0) return program;
  // 53-я неделя ломает валидатор (BAD_WEEKS: максимум 52) — не вставляем.
  if (clonedWeeks.length >= 52) return program;
  const src = clonedWeeks[idx];
  const deloadWeek: UserWeek = JSON.parse(JSON.stringify(src));
  deloadWeek.week = afterWeek + 1;
  deloadWeek.phase = 'deload';
  deloadWeek.deload = true;
  deloadWeek.deloadApplied = true;
  // Deload-неделя не должна наследовать taper-флаг исходной недели.
  delete (deloadWeek as unknown as { taperApplied?: boolean }).taperApplied;
  // И маркер авторегуляции: новая deload-неделя не получала вывод авторегуляции
  // (иначе повторный apply с тем же выводом сочтёт её уже обработанной).
  delete (deloadWeek as unknown as { autoregApplied?: string }).autoregApplied;
  deloadWeek.note = 'Deload (авто-рекомендация)';
  // Новые id сессий/блоков: копия недели не должна делить id с исходной
  // (isUserProgramShape требует уникальные id, allBlockIdsUnique — инвариант).
  const oldBlockIds = new Set<string>();
  for (const s of src.sessions ?? []) for (const b of s.blocks ?? []) oldBlockIds.add(b.id);
  const blockIdMap = new Map<string, string>();
  for (const id of oldBlockIds) blockIdMap.set(id, newId('blk'));
  for (const s of deloadWeek.sessions ?? []) {
    s.id = newId('ses');
    for (const b of s.blocks ?? []) {
      const oldId = b.id;
      b.id = blockIdMap.get(oldId) ?? newId('blk');
      if (b.supersetWith) {
        const mapped = blockIdMap.get(b.supersetWith);
        if (mapped) b.supersetWith = mapped;
        else {
          delete b.supersetWith;
          delete b.supersetKind;
        }
      }
      const origLen = b.sets.length;
      if (origLen === 0) continue; // пустой черновой блок не превращаем в {} подход
      const newLen = Math.max(1, Math.round(origLen * 0.5));
      b.sets = b.sets.slice(0, newLen);
      for (const st of b.sets) {
        st.rir = Math.min(5, (typeof st.rir === 'number' ? st.rir : 2) + 2);
        if (typeof st.weight === 'number') st.weight = Math.round(st.weight * 0.6 * 10) / 10;
        if (typeof st.pctOf1RM === 'number' && st.pctOf1RM > 0) {
          st.pctOf1RM = Math.min(1.5, Math.round(st.pctOf1RM * 0.6 * 10000) / 10000);
        }
      }
      b.comment = b.comment ? `${b.comment} · Deload` : 'Deload';
    }
  }
  // Сдвинуть последующие недели
  for (let i = idx + 1; i < clonedWeeks.length; i++) clonedWeeks[i].week += 1;
  clonedWeeks.splice(idx + 1, 0, deloadWeek);
  const newProg: UserProgram = JSON.parse(JSON.stringify(program));
  if (newProg.bb) {
    newProg.bb.weeks = clonedWeeks as UserWeek[];
    newProg.meta.weeks = clonedWeeks.length;
  } else if (newProg.hybrid) {
    (newProg.hybrid as any).bbWeeks = clonedWeeks;
    // Длина hybrid-плана = bbWeeks; без синхронизации validateProgram блокирует
    // сохранение ошибкой HYBRID_WEEKS_MISMATCH.
    (newProg.hybrid as any).weeksOverride = clonedWeeks.length;
    newProg.meta.weeks = clonedWeeks.length;
  }
  return newProg;
}
