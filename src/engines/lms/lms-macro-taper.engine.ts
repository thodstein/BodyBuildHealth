/**
 * lms-macro-taper.engine.ts — применение тапера/пика к неделям ГОДОВОГО макроцикла (ПЛ).
 *
 * Закрывает gap: buildSrcMacrocycle раньше просто циклировал недели цикла в
 * peak/competition блоки БЕЗ реального тапера — фаза «пик» ничем не отличалась
 * от обычной тренировочной, неделя соревнований была повторением ближайшей
 * тренировочной недели, mock meet и пост-соревновательное восстановление
 * отсутствовали вовсе.
 *
 * Теперь для КАЖДОГО соревнования (недели с macroPhase='competition'):
 *  - предшествующие недели peak-блока → кривая тапера (канон lms-taper.engine);
 *  - неделя соревнований → meet-неделя: прикиды + разминка, аксессуары ×0.5;
 *  - неделя ЗА (taperWeeks+1) до старта → mock meet (имитация прикидок);
 *  - неделя ПОСЛЕ старта → пост-соревновательное восстановление (объём ×0.5, RIR +3).
 */
import { buildPLTaperCurve, type TaperCurvePoint, type TaperMode, type TaperWeightGoal } from './lms-taper.engine';
import { buildPLPeakBlockLayout, dateWeeksForward } from './lms-peak-block.engine';
import { computeMeetAttemptsFromPmRow, isCompetitionMainLift, type LMSPlanWeek } from './lms-builder.engine';
import { workWeight } from './lms-progression.engine';
import { calcSessionMetrics, type SRExercise } from './lms-metrics.engine';
import { norm } from '../norm';
import type { MeetAttemptsInfo, MeetStrategy } from './competition-attempts';

export interface MacroTaperOpts {
  /** Раскладка тапера (канон): classic / pl / pro. */
  mode?: TaperMode;
  /** Весовая цель тапера (влияет на объём). */
  weightGoal?: TaperWeightGoal;
  /** Стратегия прикидов. */
  strategy?: MeetStrategy;
  /** Ставить mock meet перед каждым соревнованием. */
  mockMeet?: boolean;
  /** Ставить пост-соревновательную неделю после каждого старта. */
  postMeet?: boolean;
  /** Число тапер-недель перед соревнованием (по умолчанию 2). */
  taperWeeksPerBlock?: number;
  /** ОКНО до старта (weeksToMeet) — кривая блока = вход в пик + глубокий тапер
   *  (lms-peak-block.engine). Если задано, taperWeeksPerBlock = недели глубокого
   *  тапера внутри окна. Иначе — только taperWeeksPerBlock глубокого тапера. */
  windowWeeks?: number;
  /** Весь окно = непрерывный тапер (без отдельного «входа в пик»). */
  wholeWindowAsTaper?: boolean;
  /** Пиковый цикл ПЛ (period=peak) — если задан, кривая берётся ИЗ цикла (интеграция пиковых циклов). */
  peakCycleId?: string;
  /** P1-7: множитель авторегуляции, уже вшитый в веса базовых недель (подтверждённый
   *  конфиг `plAutoRegCfg`). Прикиды соревнований считаются от немасштабированного
   *  `pmRow`, поэтому без этого множителя попытки «прыгали» бы обратно к плану. */
  autoRegMult?: number;
}

export interface MacroTaperResult {
  weeks: LMSPlanWeek[];
  notes: string[];
}

const isMain = (e: { name?: string; load?: string; group?: string }) => isCompetitionMainLift(e);

/** Пересчёт метрик сессии после трансформации сетов. */
function remeasure(day: LMSPlanWeek['days'][number]): LMSPlanWeek['days'][number] {
  const metricsEx: SRExercise[] = day.exercises.map((pe) => ({
    name: pe.name,
    group: pe.group,
    coef: pe.coef,
    mnosz: pe.mnosz,
    pm: pe.pm,
    sets: pe.workSets.map((ws) => ({ weight: ws.weight, reps: ws.reps, sets: ws.sets })),
  }));
  return { ...day, metrics: calcSessionMetrics(metricsEx) };
}

/** Применить одну точку канонической кривой к неделе (макро-контекст). */
function applyCurvePoint(wk: LMSPlanWeek, pt: TaperCurvePoint, strategy: MeetStrategy, isLast: boolean): LMSPlanWeek {
  // Соревновательная неделя ПЛ-протокола (100% ПМ): основные движения — только разминка
  // 50/70/90% × 3/2/1 + прикиды (meetAttempts) отдельно: «разминка → открытие → 2-3 прохода».
  const protocolFinal = isLast && pt.warmupOnly === true;
  const days = wk.days.map((d) => {
    const exercises = d.exercises.map((e) => {
      if (isMain(e)) {
        if (protocolFinal) {
          const warmup = [
            { sets: 1, reps: 3, weight: Math.round(workWeight(e.pm, 0.5) * 10) / 10, rir: 3, pct: 0.5 },
            { sets: 1, reps: 2, weight: Math.round(workWeight(e.pm, 0.7) * 10) / 10, rir: 2, pct: 0.7 },
            { sets: 1, reps: 1, weight: Math.round(workWeight(e.pm, 0.9) * 10) / 10, rir: 1, pct: 0.9 },
          ];
          return { ...e, rir: pt.rirTarget ?? 0, workSets: warmup };
        }
        const hasTopWorkSet = e.workSets.length > 1 && e.workSets.some((s) => s.pct >= 0.75);
        return {
          ...e,
          rir: pt.rirTarget != null ? pt.rirTarget : e.rir + pt.rirShift,
          workSets: e.workSets.map((ws) => {
            const isWarmupSet = hasTopWorkSet && ws.pct <= 0.6;
            const pct = !isWarmupSet && pt.intensityMode === 'set_pct' && pt.intensityPct > 0 ? pt.intensityPct : ws.pct;
            const reps = !isWarmupSet && pt.singles ? 1 : ws.reps;
            const weight = Math.round(workWeight(e.pm, pct) * 10) / 10;
            const sets = isWarmupSet ? ws.sets : Math.max(1, Math.round(ws.sets * pt.volumePct));
            return {
              ...ws,
              sets,
              pct,
              reps,
              weight,
              rir: pt.rirTarget != null && !isWarmupSet ? pt.rirTarget : ws.rir + (isWarmupSet ? 0 : pt.rirShift),
            };
          }),
        };
      }
      return {
        ...e,
        rir: e.rir + pt.rirShift,
        workSets: e.workSets.map((ws) => ({
          ...ws,
          sets: Math.max(1, Math.round(ws.sets * pt.volumePct)),
          rir: ws.rir + pt.rirShift,
        })),
      };
    });
    return remeasure({ ...d, exercises });
  });
  return {
    ...wk,
    days,
    taperWeek: true,
    taperNote: `${pt.label}${pt.focus ? `: ${pt.focus}` : ''} · стратегия ${strategy}`,
  };
}

/** Превратить неделю в неделю прикидов (mock meet или соревнования). */
function toAttemptsWeek(
  wk: LMSPlanWeek,
  kind: 'mock' | 'meet',
  strategy: MeetStrategy,
  autoRegMult = 1,
): LMSPlanWeek | null {
  // P1-7: попытки считаются от НЕмасштабированного `pmRow`, а тренировочные веса
  // недели уже несут множитель авторегуляции. Берём множитель из самой недели
  // (если он вшит), иначе — из опций сезона, иначе 1.
  const mult =
    Number.isFinite(wk.attemptAutoRegMult) && (wk.attemptAutoRegMult as number) > 0
      ? (wk.attemptAutoRegMult as number)
      : Number.isFinite(autoRegMult) && autoRegMult > 0
        ? autoRegMult
        : 1;
  const raw = computeMeetAttemptsFromPmRow(wk.pmRow, strategy);
  if (!raw) return null;
  const sc = (v: number) => Math.round(v * mult * 10) / 10;
  const attempts: MeetAttemptsInfo =
    mult === 1
      ? raw
      : {
          ...raw,
          lifts: raw.lifts.map((l) => ({
            ...l,
            opener: sc(l.opener),
            second: sc(l.second),
            third: sc(l.third),
            target: sc(l.target),
            warmup: l.warmup.map((w) => ({ ...w, weight: sc(w.weight) })),
          })),
        };
  const liftByName = new Map(attempts.lifts.map((l) => [norm(l.name), l]));
  const matchLift = (name: string) => {
    const exact = liftByName.get(norm(name));
    if (exact) return exact;
    const n = norm(name);
    if (/присед|сквот/.test(n)) return attempts.lifts.find((l) => /присед|сквот/.test(norm(l.name)));
    if (/жим.*леж|леж.*жим/.test(n)) return attempts.lifts.find((l) => /жим.*леж|леж.*жим/.test(norm(l.name)));
    if (/станов/.test(n)) return attempts.lifts.find((l) => /станов/.test(norm(l.name)));
    return undefined;
  };
  const days = wk.days.map((d) => {
    const exercises = d.exercises.map((e) => {
      const lift = matchLift(e.name);
      if (lift) {
        const mk = (weight: number, rir: number) => ({
          pct: Math.round((weight / Math.max(1, wk.pmRow[e.name] ?? e.pm)) * 1000) / 1000,
          reps: 1,
          sets: 1,
          weight,
          rir,
        });
        // 🔥 Прайминг за 1-2 дня до старта (только в неделе соревнований).
        // P1-7: прайминг считается от немасштабированного `pmRow`, поэтому множитель
        // авторегуляции применяется и к нему (как к весам подходов ниже).
        const primingWeight = (pct: number) => Math.round(workWeight(wk.pmRow[e.name] ?? e.pm, pct) * mult * 10) / 10;
        const priming =
          kind === 'meet'
            ? [
                { sets: 1, reps: 1, weight: primingWeight(0.6), rir: 3, pct: 0.6 },
                { sets: 1, reps: 1, weight: primingWeight(0.7), rir: 3, pct: 0.7 },
              ]
            : [];
        return { ...e, rir: 1, workSets: [...priming, mk(lift.opener, 2), mk(lift.second, 1), mk(lift.third, 0)] };
      }
      return {
        ...e,
        rir: e.rir + 1,
        workSets: e.workSets.map((ws) => ({ ...ws, sets: Math.max(1, Math.round(ws.sets * 0.5)) })),
      };
    });
    return remeasure({ ...d, exercises });
  });
  return {
    ...wk,
    days,
    [kind === 'mock' ? 'mockMeet' : 'meetWeek']: true,
    meetAttempts: attempts,
    // P1-7: база прикидов — НЕмасштабированный pmRow недели, множитель — отдельным
    // полем. «🔄 Обновить прикиды» (refreshMeetAttempts) пересчитает от той же базы
    // и вернёт те же веса, а не «сырой» план.
    attemptPmRow: wk.pmRow,
    ...(mult !== 1 ? { attemptAutoRegMult: mult } : {}),
    taperNote:
      kind === 'mock'
        ? '🎯 Имитация соревнований (mock meet): прикиды-синглы (опенер RIR2 → вторая RIR1 → третья RIR0), аксессуары ×0.5.'
        : '🏁 Соревнования: прикиды (опенер/вторая/третья ×1) как подходы дня старта + 🔥 прайминг-синглы 60/70% за 1-2 дня, аксессуары ×0.5.',
  };
}

/** Пост-соревновательная неделя: объём ×0.5, RIR +3. */
function toPostMeetWeek(wk: LMSPlanWeek, volumeMult = 0.5): LMSPlanWeek {
  const days = wk.days.map((d) => {
    const exercises = d.exercises.map((e) => ({
      ...e,
      rir: e.rir + 3,
      workSets: e.workSets.map((ws) => ({
        ...ws,
        sets: Math.max(1, Math.round(ws.sets * volumeMult)),
        rir: ws.rir + 3,
      })),
    }));
    return remeasure({ ...d, exercises });
  });
  return {
    ...wk,
    days,
    sourcePhase: 'deload',
    macroPhase: 'transition',
    postMeet: true,
    meetAttempts: undefined,
    taperNote: `🔄 Пост-соревновательное восстановление: объём ×${volumeMult}, RIR +3 — полная разгрузка после старта.`,
  };
}

/**
 * Применить тапер/пик к неделям макроцикла ПЛ (идемпотентно: уже размеченные
 * недели не трогаются). Возвращает новый массив недель и заметки.
 */
export function applyMacroTaperToPLWeeks(weeks: LMSPlanWeek[], opts?: MacroTaperOpts): MacroTaperResult {
  const notes: string[] = [];
  const mode: TaperMode = opts?.mode ?? 'classic';
  const weightGoal: TaperWeightGoal = opts?.weightGoal ?? 'maintain';
  const strategy: MeetStrategy = opts?.strategy ?? 'balanced';
  const taperWeeks = Math.max(1, Math.min(3, opts?.taperWeeksPerBlock ?? 2));
  // A1: если задано окно до старта — кривая блока = вход в пик + глубокий тапер
  // (lms-peak-block.engine). Иначе — только taperWeeks глубокого тапера (legacy).
  const layout =
    opts?.windowWeeks != null
      ? buildPLPeakBlockLayout({
          windowWeeks: opts.windowWeeks,
          taperWeeks,
          mode,
          weightGoal,
          mockMeet: opts?.mockMeet,
          meetWeek: true,
          postMeet: opts?.postMeet,
          wholeWindowAsTaper: opts?.wholeWindowAsTaper,
          peakCycleId: opts?.peakCycleId,
        })
      : null;
  const curve = layout
    ? layout.curve
    : buildPLTaperCurve({ taperWeeks, mode, weightGoal, peakCycleId: opts?.peakCycleId });
  if (!Array.isArray(weeks) || weeks.length === 0) return { weeks, notes };

  const out = weeks.map((w) => ({ ...w }));
  const alreadyMarked = (w: LMSPlanWeek) => !!(w.taperWeek || w.mockMeet || w.meetWeek || w.postMeet);

  for (let ci = 0; ci < out.length; ci++) {
    const meetWk = out[ci];
    if (meetWk.macroPhase !== 'competition') continue;
    if (alreadyMarked(meetWk)) continue;

    // ── 1. Meet-неделя: прикиды + разминка, аксессуары ×0.5 ──
    const meet = toAttemptsWeek(meetWk, 'meet', strategy, opts?.autoRegMult);
    if (!meet) continue;
    out[ci] = meet;
    notes.push(`🏁 Соревнование (нед ${meet.week}): прикиды ${strategy}, аксессуары ×0.5.`);

    // ── 2. Тапер к предыдущим неделям peak-блока (непрерывный диапазон фазы peak) ──
    const peakIdx: number[] = [];
    for (let p = ci - 1; p >= 0 && out[p].macroPhase === 'peak'; p--) peakIdx.unshift(p);
    // Применяем ВСЮ кривую (ramp + taper) к доступным peak-неделям; если peak-недель
    // меньше — берём ПОСЛЕДНИЕ applyCount точек (финал всегда самый глубокий).
    // Раньше брали curve[0..applyCount-1] — начало кривой, и финальная неделя
    // получала неглубокий тапер (аудит 2026-11).
    const applyCount = Math.min(curve.length, peakIdx.length);
    const curveOffset = Math.max(0, curve.length - applyCount);
    for (let t = 0; t < applyCount; t++) {
      const idx = peakIdx[peakIdx.length - applyCount + t];
      if (alreadyMarked(out[idx])) continue;
      out[idx] = applyCurvePoint(out[idx], curve[curveOffset + t], strategy, t === applyCount - 1);
    }
    if (applyCount > 0)
      notes.push(
        `📉 Тапер (${mode}): нед ${peakIdx
          .slice(-applyCount)
          .map((i) => out[i].week)
          .join(', ')} — объём ↓, RIR ↑.`,
      );

    // A2-fix: старт ровно после предыдущего соревнования — недель под тапер/пик нет
    // (цикл поиска peak-недель останавливается на предыдущем competition). Это крайний,
    // но реальный кейс спаренных стартов; тапер физически негде разместить — честно
    // предупреждаем, чтобы спортсмен снизил объём вручную.
    if (applyCount === 0 && ci > 0 && out[ci - 1].macroPhase === 'competition') {
      notes.push(
        `⚠ Старт (нед ${meet.week}) идёт сразу после предыдущего соревнования — нет недель для тапера/пика; при спаренных стартах снизьте объём вручную.`,
      );
    }

    // ── 3. Mock meet: между ramp и глубоким тапером (согласовано с appendPLTaperWeeks),
    //    либо перед peak-блоком, если явный taperWeeks короче applyCount. ──
    if (opts?.mockMeet) {
      const mockOffset = Math.min(Math.max(1, taperWeeks), applyCount);
      const candidateIdx = ci - mockOffset - 1;
      const mockIdx =
        candidateIdx >= 0 && out[candidateIdx]?.macroPhase !== 'competition' && !out[candidateIdx]?.meetWeek
          ? candidateIdx
          : ci - applyCount - 1;
      if (mockIdx >= 0 && !out[mockIdx].mockMeet && !out[mockIdx].meetWeek && !out[mockIdx].postMeet && out[mockIdx].macroPhase !== 'competition') {
        const mock = toAttemptsWeek(out[mockIdx], 'mock', strategy, opts?.autoRegMult);
        if (mock) {
          out[mockIdx] = mock;
          notes.push(`🎯 Mock meet (нед ${mock.week}) — имитация прикидок за 10-14 дней до старта.`);
        }
      }
    }

    // ── 4. Пост-соревновательная неделя ПОСЛЕ старта ──
    if (opts?.postMeet) {
      const afterIdx = ci + 1;
      if (afterIdx < out.length && !alreadyMarked(out[afterIdx]) && out[afterIdx].macroPhase !== 'competition') {
        out[afterIdx] = toPostMeetWeek(out[afterIdx]);
        notes.push(`🔄 Пост-соревновательное восстановление (нед ${out[afterIdx].week}): объём ×0.5, RIR +3.`);
      }
    }
  }

  return { weeks: out, notes };
}

// ═══════════════════════════════════════════════════════════════════════════
// C2 — ТАПЕР ПО ВСЕМУ СЕЗОНУ (несколько соревнований).
// ═══════════════════════════════════════════════════════════════════════════

export interface PLSeasonMeet {
  id: string;
  name: string;
  /** Недель до старта (1-52, от начала сезона). */
  weeksToStart: number;
}

export interface PLSeasonPeaksOpts extends Omit<MacroTaperOpts, 'taperWeeksPerBlock'> {
  /** Окно пик-блока для каждого старта (weeksToMeet). По умолчанию — weeksToStart старта. */
  windowWeeks?: number;
  /** Дата начала сезона (ISO) — календарная разметка всех недель плана вперёд. */
  seasonStart?: string;
  /** Сохранять полную длину базового сезона, даже если она больше последнего старта (например 34 нед при 1 старте на 8 нед). */
  preserveBaseLength?: boolean;
}

export interface PLSeasonPeaksResult {
  weeks: LMSPlanWeek[];
  notes: string[];
}

/**
 * Полный план на сезон: базовые недели цикла продлеваются до самого дальнего
 * старта, под каждое соревнование ставится пик-блок (окно → вход в пик + mock +
 * глубокий тапер + соревнования [+ пост]), сдвоенные блоки защищены от наложения.
 */
export function buildPLSeasonPeaks(
  baseWeeks: LMSPlanWeek[],
  meets: PLSeasonMeet[],
  opts?: PLSeasonPeaksOpts,
): PLSeasonPeaksResult {
  const sorted = (meets ?? [])
    .filter((m) => Number.isFinite(m.weeksToStart) && m.weeksToStart >= 1)
    .sort((a, b) => a.weeksToStart - b.weeksToStart);
  if (sorted.length === 0) return { weeks: baseWeeks ?? [], notes: ['⚠ Сезон пуст — пик-блоки не построены.'] };
  const base = baseWeeks ?? [];
  if (base.length === 0) return { weeks: [], notes: ['⚠ Нет базового плана — сезон не построен.'] };

  const postW = opts?.postMeet ? 1 : 0;
  const maxWeek = Math.max(...sorted.map((m) => m.weeksToStart));
  // По умолчанию уважаем контракт P2-14 (maxWeek + postW), но для многоблочных сезонов
  // (assembleSeasonPlan) передаём preserveBaseLength: true, чтобы не обрезать 34 нед до 9.
  const total = opts?.preserveBaseLength ? Math.max(base.length, maxWeek + postW) : maxWeek + postW;

  // Продлеваем базовые недели до длины сезона (повтор последней как наполнитель).
  // Сохраняем macroPhase исходных недель (раньше молча сбрасывалась в undefined).
  const out: LMSPlanWeek[] = [];
  for (let i = 0; i < total; i++) {
    const src = base[i] ?? base[base.length - 1];
    const wk: LMSPlanWeek = {
      ...src,
      week: i + 1,
      macroPhase: i < base.length ? src.macroPhase : undefined,
    };
    delete (wk as { meetAttempts?: unknown }).meetAttempts;
    delete (wk as { taperWeek?: unknown }).taperWeek;
    delete (wk as { meetWeek?: unknown }).meetWeek;
    delete (wk as { mockMeet?: unknown }).mockMeet;
    delete (wk as { postMeet?: unknown }).postMeet;
    delete (wk as { rampWeek?: unknown }).rampWeek;
    delete (wk as { taperNote?: unknown }).taperNote;
    delete (wk as { sourcePhase?: unknown }).sourcePhase;
    out.push(wk);
  }

  // Отмечаем недели соревнований и их peak-окна.
  // Для 2+ стартов без явного windowWeeks ограничиваем окно межсоревновательным интервалом (≤ 4 нед),
  // чтобы второй старт не перезаписывал предыдущий тренировочный блок.
  for (let mi = 0; mi < sorted.length; mi++) {
    const m = sorted[mi];
    const prevMeetWeek = mi > 0 ? sorted[mi - 1].weeksToStart : 0;
    const gap = m.weeksToStart - prevMeetWeek - 1;
    const compIdx = m.weeksToStart - 1;
    out[compIdx] = { ...out[compIdx], macroPhase: 'competition' };
    const defaultWin = sorted.length >= 2 ? Math.min(4, Math.max(1, gap)) : Math.min(m.weeksToStart - 1, 8);
    const rawWin = opts?.windowWeeks != null ? opts.windowWeeks : defaultWin;
    const win = Math.max(1, sorted.length >= 2 && opts?.windowWeeks == null ? Math.min(rawWin, Math.max(1, gap)) : rawWin);
    for (let w = 1; w <= win; w++) {
      const idx = compIdx - w;
      if (idx >= 0 && out[idx].macroPhase !== 'competition') out[idx] = { ...out[idx], macroPhase: 'peak' };
    }
  }

  const res = applyMacroTaperToPLWeeks(out, {
    mode: opts?.mode,
    weightGoal: opts?.weightGoal,
    strategy: opts?.strategy,
    mockMeet: opts?.mockMeet,
    postMeet: opts?.postMeet,
    windowWeeks: opts?.windowWeeks,
    wholeWindowAsTaper: opts?.wholeWindowAsTaper,
    peakCycleId: opts?.peakCycleId,
    autoRegMult: opts?.autoRegMult,
  });

  // P2-6: календарная разметка вперёд от начала сезона.
  const weeks = opts?.seasonStart ? dateWeeksForward(res.weeks, opts.seasonStart) : res.weeks;

  const notes = [
    `📅 Сезон: ${sorted.map((m) => `«${m.name}» нед ${m.weeksToStart}`).join(' · ')} → план на ${total} нед.`,
    ...res.notes,
  ];
  return { weeks, notes };
}
