/**
 * lms-comp-gap.engine.ts — ПЛ-циклы МЕЖДУ соревнованиями (задача 2 плана).
 *
 * Если выбранный цикл больше чистого тренировочного окна между стартами
 * (например 8-нед цикл при 12 нед между соревнованиями, из которых 3 нед тапер +
 * старт + пост), цикл УЖИМАЕТСЯ через fitCycleToWeeks БЕЗ потери логики
 * (фазы/темп сохранены), под каждый старт применяется taper/пик через
 * buildPLSeasonPeaks, и ни одна неделя между стартами не простаивает.
 *
 * Цикл на каждый пролёт можно АВТО-подобрать (лучший из candidateCyclesForSlot)
 * или ВЫБРАТЬ ВРУЧНУЮ из подходящих в базе (mode:'manual' + selections).
 * ЛЮБОЕ ИЗМЕНЕНИЕ РАСКЛАДКИ — ТОЛЬКО ПО СОГЛАСИЮ (consents + applyFitConsent).
 *
 * Аддитивный: buildPLSeasonPeaks / appendPLTaperWeeks НЕ меняются — используются как есть.
 */
import { buildLMSPlan, originalCycleWeeks, type LMSBuildInput, type LMSPlanWeek } from './lms-builder.engine';
import { buildPLSeasonPeaks, type MacroTaperOpts, type PLSeasonMeet } from './lms-macro-taper.engine';
import {
  candidateCyclesForSlot,
  fitCycleToWeeks,
  applyFitConsent,
  PL_MIN_CYCLE_WEEKS,
  type PLSeasonPeriod,
  type PLSeasonSlot,
} from './lms-season.engine';
import type { LMSRankedCycle, LMSSelectorInput } from './lms-selector.engine';
import type { SRCycleTemplate } from '../../data/lms-cycles/lms-types';
import type { PED } from '../bb/bb-ped-adaptation.engine';
import { ruCount, RU_GAPS } from '../ru-plural';

export interface GapSegment {
  meetId: string; // старт, К КОТОРОМУ ведёт сегмент
  meetName: string;
  meetWeek: number;
  startWeek: number; // 1-индекс первой недели сегмента
  endWeek: number; // 1-индекс последней недели сегмента (вкл. meet+post)
  availableWeeks: number; // чистое тренировочное окно (без тапера/старта/поста)
  cycleId: string;
  cycleTitle: string;
  cycleWeeks: number; // исходная длина выбранного цикла
  fitWeeks: number | null; // ужатая/растянутая длина (null = окно слишком мало или без согласия)
  fitMode: 'exact' | 'proposed_extend' | 'proposed_shrink' | 'strict_skip' | 'skip';
  needsConsent: boolean; // true → требует согласия
  fittedCycle: SRCycleTemplate | null; // производный шаблон (сжатый/растянутый)
  taperWeeks: number;
  candidates: LMSRankedCycle[];
  notes: string[];
}

export interface GapSlotInput {
  period?: PLSeasonPeriod; // фаза между стартами (по умолчанию strength)
  weeks?: number; // пользовательское число недель слота (по умолчанию = окно)
  weeksMin?: number;
  weeksMax?: number;
}

export interface CompGapOptions {
  selector: LMSSelectorInput;
  mode?: 'auto' | 'manual';
  selections?: Record<string | number, string>; // manual: id цикла на ключ пролёта (meetId; числовой индекс — legacy)
  consents?: Record<string | number, boolean>; // согласие на изменение пролёта (meetId; числовой индекс — legacy)
  cycleForGap?: (gapIndex: number) => SRCycleTemplate | undefined; // прямой выбор (без кандидатов)
  slotForGap?: (gapIndex: number) => GapSlotInput; // переопределение фазы окна
  taper?: MacroTaperOpts;
  minCycleFloor?: number;
}

export interface CompGapBuildResult {
  segments: GapSegment[];
  totalPlanWeeks: number;
  weeks: LMSPlanWeek[]; // финальные недели сезона (с пик-блоками buildPLSeasonPeaks)
  notes: string[];
  /** Недели без тренировочного блока (позиции в календаре сохранены) — P2-6. */
  emptyWeeks?: number[];
  /** Сколько недель реально имеют тренировки (`totalPlanWeeks - emptyWeeks.length`). */
  trainingWeeks?: number;
}

export interface CompGapBuildOptions extends CompGapOptions {
  // Параметры сборки недель (как в assembleSeasonPlan):
  pmMap: Record<string, number>;
  fallbackPm?: number;
  progressionMode?: LMSBuildInput['mode'];
  courseIntensity?: LMSBuildInput['courseIntensity'];
  peds?: PED[];
  pedDoses?: Record<string, number>;
  nutrition?: LMSBuildInput['nutrition'];
  acwr?: LMSBuildInput['acwr'];
  autoReg?: LMSBuildInput['autoReg'];
  pmAutoReg?: LMSBuildInput['pmAutoReg'];
  periodization?: LMSBuildInput['periodization'];
  volumeGoal?: LMSBuildInput['volumeGoal'];
  focusLift?: LMSBuildInput['focusLift'];
  currentReadiness?: number;
  equipment?: string[];
  weakPoints?: string[];
  plWeakPoints?: LMSBuildInput['plWeakPoints'];
  weakGroupDayMap?: LMSBuildInput['weakGroupDayMap'];
  plWeakPointDayMap?: LMSBuildInput['plWeakPointDayMap'];
  weakGroupExerciseMap?: LMSBuildInput['weakGroupExerciseMap'];
  plWeakPointExerciseMap?: LMSBuildInput['plWeakPointExerciseMap'];
  orthopedicBlockedPatterns?: string[];
  diagnosticExerciseMap?: LMSBuildInput['diagnosticExerciseMap'];
  diagnosticDayMap?: LMSBuildInput['diagnosticDayMap'];
  diagnosticWeakSide?: LMSBuildInput['diagnosticWeakSide'];
  limiterExerciseMap?: LMSBuildInput['limiterExerciseMap'];
  limiterProtocolMap?: LMSBuildInput['limiterProtocolMap'];
  limiterDayMap?: LMSBuildInput['limiterDayMap'];
  recovery?: Pick<LMSBuildInput, 'bodyFat' | 'leanMass' | 'hrvMs' | 'sleepHours' | 'stressLevel'>;
}

function slotFromGap(
  availableWeeks: number,
  gapIndex: number,
  opts: CompGapOptions,
): Pick<PLSeasonSlot, 'period' | 'weeks' | 'weeksMin' | 'weeksMax'> {
  const custom = opts.slotForGap ? opts.slotForGap(gapIndex) : undefined;
  const period: PLSeasonPeriod = custom?.period ?? (availableWeeks >= 12 ? 'endurance' : 'strength');
  const weeks = custom?.weeks ?? availableWeeks;
  const min = custom?.weeksMin ?? Math.min(6, Math.max(1, availableWeeks));
  const max = custom?.weeksMax ?? Math.max(min, availableWeeks);
  return { period, weeks, weeksMin: min, weeksMax: max };
}

export function planBetweenCompetitions(meets: PLSeasonMeet[], opts: CompGapBuildOptions): CompGapBuildResult {
  const sorted = (meets ?? [])
    .filter((m) => m && Number.isFinite(m.weeksToStart) && m.weeksToStart >= 1)
    .slice()
    .sort((a, b) => a.weeksToStart - b.weeksToStart);
  const taper = opts.taper ?? {};
  const rawTaperW = Math.max(1, Math.round(taper.windowWeeks ?? taper.taperWeeksPerBlock ?? 2));
  const minMeetW = sorted.length > 0 ? sorted[0].weeksToStart : rawTaperW;
  const taperW = Math.max(1, Math.min(rawTaperW, Math.max(1, minMeetW - 2)));
  const postW = taper.postMeet ? 1 : 0;
  const floor = Math.max(1, Math.round(opts.minCycleFloor ?? 4));
  const notes: string[] = [];
  const segments: GapSegment[] = [];

  // P1-4: ключ пролёта — meetId, а не позиция в отсортированном списке.
  // Удалили/добавили старт или сдвинули окно → сохранённый выбор цикла и
  // согласие на сжатие остаются у СВОЕГО соревнования. Числовой индекс
  // поддерживаем как legacy-ключ (старые сохранения; UI мигрирует их при чтении).
  const gapSelection = (meet: PLSeasonMeet, j: number): string | undefined =>
    opts.selections?.[meet.id] ?? opts.selections?.[j];
  const gapConsent = (meet: PLSeasonMeet, j: number): boolean =>
    (opts.consents?.[meet.id] ?? opts.consents?.[j]) === true;

  if (sorted.length === 0) {
    return { segments: [], totalPlanWeeks: 0, weeks: [], notes: ['⚠ Нет соревнований — сезон не построен.'] };
  }

  const horizon = sorted[sorted.length - 1].weeksToStart + postW;

  // 1) Считаем окна пролётов и выбираем/подгоняем циклы.
  sorted.forEach((meet, j) => {
    const prev = j > 0 ? sorted[j - 1] : undefined;
    const available = prev
      ? meet.weeksToStart - prev.weeksToStart - 1 - taperW - postW
      : meet.weeksToStart - 1 - taperW;
    const startWeek = prev ? prev.weeksToStart + 1 + postW : 1;
    const endWeek = meet.weeksToStart + postW;

    // Выбор цикла на пролёт.
    const slot = slotFromGap(available, j, opts);
    const candidates = candidateCyclesForSlot(slot, opts.selector);
    let chosen: LMSRankedCycle | undefined;
    if (opts.cycleForGap) {
      const direct = opts.cycleForGap(j);
      if (direct) {
        chosen = { cycle: direct, score: 0, rationale: ['цикл выбран напрямую'], warnings: [] };
      }
    }
    if (!chosen && opts.mode === 'manual') {
      const sel = gapSelection(meet, j);
      if (sel) {
        const found = candidates.find((r) => r.cycle.meta.id === sel);
        if (found) chosen = found;
        else notes.push(`⚠ Пролёт к «${meet.name}»: цикл «${sel}» не подходит — выбран лучший из подходящих`);
      } else {
        notes.push(`⚠ Пролёт к «${meet.name}»: цикл не выбран — выбран лучший из подходящих`);
      }
    }
    if (!chosen) chosen = candidates[0];

    if (!chosen) {
      notes.push(
        `⚠ Пролёт к «${meet.name}» (нед ${meet.weeksToStart}): нет подходящих циклов в базе — недели до старта останутся БЕЗ тренировочного блока (выберите цикл вручную или сдвиньте старт)`,
      );
      segments.push({
        meetId: meet.id,
        meetName: meet.name,
        meetWeek: meet.weeksToStart,
        startWeek,
        endWeek,
        availableWeeks: available,
        cycleId: '',
        cycleTitle: 'Нет подходящего цикла',
        cycleWeeks: 0,
        fitWeeks: null,
        fitMode: 'skip',
        needsConsent: false,
        fittedCycle: null,
        taperWeeks: taperW,
        candidates,
        notes,
      });
      return;
    }

    const rawFit = fitCycleToWeeks(chosen.cycle, Math.max(1, available), {
      minCycleFloor: Math.min(PL_MIN_CYCLE_WEEKS, Math.max(1, available)),
    });
    // Окна нет вовсе (до старта 0 недель). Раньше цикл здесь молча сжимался до
    // 1 недели — обход контракта «любое изменение раскладки только по согласию».
    // Теперь noWindow идёт ТЕМ ЖЕ согласованием, что и обычное сжатие.
    const noWindow = available < 1;
    let fitWeeks: number | null;
    let fitMode: GapSegment['fitMode'];
    let needsConsent = false;
    let fittedCycle: SRCycleTemplate | null = rawFit.cycle;
    let fitNotes: string[] = [...rawFit.notes];
    if (noWindow) {
      const applied = rawFit.needsConsent ? applyFitConsent(rawFit, gapConsent(meet, j)) : rawFit;
      if (applied.mode === 'strict_skip') {
        fitWeeks = null;
        fitMode = 'strict_skip';
        needsConsent = true;
        fittedCycle = null;
        fitNotes = [...rawFit.notes, '⛔ Требует согласия на изменение раскладки — сегмент пропущен'];
      } else {
        // P1-6: fittedCycle=null давал ПУСТУЮ неделю (дни без упражнений) на старте.
        // Берём одну базовую неделю цикла как стартовую (pmRow есть → прикиды
        // сверху считаются), заметка честно это говорит.
        fitWeeks = 1;
        fitMode = 'skip';
        fittedCycle = applied.cycle;
        fitNotes = [
          'окно между стартами слишком мало — стартовая неделя собрана из 1 недели цикла «' +
            chosen.cycle.meta.title +
            '» (прикиды сверху), время не простаивает',
        ];
      }
    } else if (rawFit.needsConsent) {
      needsConsent = true;
      const consent = gapConsent(meet, j);
      const applied = applyFitConsent(rawFit, consent);
      if (applied.mode === 'strict_skip') {
        fitWeeks = null;
        fitMode = 'strict_skip';
        fittedCycle = null;
        fitNotes = [...rawFit.notes, '⛔ Требует согласия на изменение раскладки — сегмент пропущен'];
      } else {
        fitWeeks = applied.weeks;
        fitMode = applied.mode as GapSegment['fitMode'];
        fittedCycle = applied.cycle;
        needsConsent = false;
        fitNotes = applied.notes;
      }
    } else {
      // exact или strict_skip без согласия (окно < floor)
      if (rawFit.weeks === 0) {
        fitWeeks = null;
        fitMode = 'skip';
        fittedCycle = null;
      } else {
        fitWeeks = rawFit.weeks;
        fitMode = rawFit.mode as GapSegment['fitMode'];
      }
      fitNotes = rawFit.notes;
    }
    const segNotes = [
      `Пролёт к «${meet.name}» (нед ${meet.weeksToStart}): окно ${available} нед, тапер ${taperW} нед${postW ? ' + пост' : ''}, цикл «${chosen.cycle.meta.title}» (${originalCycleWeeks(chosen.cycle)} нед)`,
      ...fitNotes,
    ];
    if (!noWindow && available < floor && fitWeeks != null)
      segNotes.push(`окно меньше комфортного минимума (${floor} нед) — цикл ужат до ${fitWeeks} нед`);
    segments.push({
      meetId: meet.id,
      meetName: meet.name,
      meetWeek: meet.weeksToStart,
      startWeek,
      endWeek,
      availableWeeks: available,
      cycleId: chosen.cycle.meta.id,
      cycleTitle: chosen.cycle.meta.title,
      cycleWeeks: originalCycleWeeks(chosen.cycle),
      fitWeeks,
      fitMode,
      needsConsent,
      fittedCycle,
      taperWeeks: taperW,
      candidates,
      notes: segNotes,
    });
  });

  // 2) Собираем базовые недели сезона: каждый пролёт заполняется своим циклом
  //    (циклически), meet/post/тапер-недели будут перекрыты пик-блоком.
  // P2-6: если у пролёта нет цикла, неделя не «притворяется» планом — она помечается
  // `emptyBlock` с причиной (позиции стартов абсолютные, выбросить неделю нельзя).
  const segReasonOf = (seg: GapSegment | undefined): string => {
    if (!seg) return 'неделя вне сегментов сезона — цикл не определён';
    if (seg.fitMode === 'strict_skip') {
      return `сегмент к «${seg.meetName}» пропущен: окно ${seg.availableWeeks} нед не позволяет цикл (нужно согласие на изменение раскладки)`;
    }
    return `к «${seg.meetName}» не подобран цикл (окно ${seg.availableWeeks} нед)`;
  };
  const placeholder = (week: number, reason: string): LMSPlanWeek => ({
    week,
    pmRow: {},
    days: [],
    macroPhase: 'endurance',
    emptyBlock: true,
    blockNote: reason,
  });

  // Предварительная сборка плана каждого пролёта ОДИН раз (детерминизм, без повторов).
  const segOutputs = new Map<number, LMSPlanWeek[]>();
  let runningPmMap: Record<string, number> = { ...opts.pmMap };
  segments.forEach((seg, j) => {
    if (
      !seg.fittedCycle ||
      seg.fitWeeks == null ||
      seg.fitWeeks < 1 ||
      seg.fitMode === 'strict_skip' ||
      seg.needsConsent
    )
      return;
    const out = buildLMSPlan({
      template: seg.fittedCycle,
      pmMap: runningPmMap,
      fallbackPm: opts.fallbackPm,
      mode: opts.progressionMode,
      courseIntensity: opts.courseIntensity,
      weeksOverride: seg.fitWeeks,
      requireSourceChangeConsent: true,
      sourceChangeConsent: true,
      progressionEnabled: true,
      faithful: true,
      volumeGoal: opts.volumeGoal,
      focusLift: opts.focusLift,
      currentReadiness: opts.currentReadiness,
      equipment: opts.equipment,
      weakPoints: opts.weakPoints,
      plWeakPoints: opts.plWeakPoints,
      weakGroupDayMap: opts.weakGroupDayMap,
      plWeakPointDayMap: opts.plWeakPointDayMap,
      weakGroupExerciseMap: opts.weakGroupExerciseMap,
      plWeakPointExerciseMap: opts.plWeakPointExerciseMap,
      orthopedicBlockedPatterns: opts.orthopedicBlockedPatterns,
      diagnosticExerciseMap: opts.diagnosticExerciseMap,
      diagnosticDayMap: opts.diagnosticDayMap,
      diagnosticWeakSide: opts.diagnosticWeakSide,
      limiterExerciseMap: opts.limiterExerciseMap,
      limiterProtocolMap: opts.limiterProtocolMap,
      limiterDayMap: opts.limiterDayMap,
      peds: opts.peds,
      pedDoses: opts.pedDoses,
      nutrition: opts.nutrition,
      acwr: opts.acwr,
      autoReg: opts.autoReg,
      pmAutoReg: opts.pmAutoReg,
      periodization: opts.periodization,
      ...(opts.recovery ?? {}),
    });
    const lastPmRow = out.weeks[out.weeks.length - 1]?.pmRow;
    if (lastPmRow) runningPmMap = { ...runningPmMap, ...lastPmRow };
    segOutputs.set(j, out.weeks.length > 0 ? out.weeks : [placeholder(1, segReasonOf(seg))]);
  });

  const baseWeeks: LMSPlanWeek[] = [];
  for (let w = 1; w <= horizon; w++) {
    const segIdx = segments.findIndex((s) => w >= s.startWeek && w <= s.endWeek);
    const seg = segIdx >= 0 ? segments[segIdx] : segments[segments.length - 1];
    if (!seg || seg.fitWeeks == null || seg.fitWeeks < 1) {
      baseWeeks.push(placeholder(w, segReasonOf(seg)));
      continue;
    }
    const fitCycleWeeks = segOutputs.get(segIdx >= 0 ? segIdx : segments.length - 1) ?? [
      placeholder(1, segReasonOf(seg)),
    ];
    const rel = (w - seg.startWeek) % fitCycleWeeks.length;
    const src = fitCycleWeeks[rel] ?? fitCycleWeeks[fitCycleWeeks.length - 1];
    baseWeeks.push({ ...src, week: w, macroPhase: 'endurance' });
  }

  // 3) Пик-блоки под каждый старт (вход в пик + mock + тапер + старт + пост).
  let weeks = baseWeeks;
  if (sorted.length > 0 && baseWeeks.length > 0) {
    const res = buildPLSeasonPeaks(baseWeeks, sorted, opts.taper ?? {});
    weeks = res.weeks;
    notes.push(...res.notes);
  }

  // Итоговое предупреждение о требующих согласия сегментах
  const blocked = segments.filter((s) => s.fitMode === 'strict_skip' && s.needsConsent);
  if (blocked.length > 0) {
    notes.push(
      `⛔ ${ruCount(blocked.length, RU_GAPS)} требуют согласия на изменение раскладки — сборка заблокирована до решения`,
    );
  }

  // P2-6: честный учёт недель без тренировочного блока (иначе «итого N нед» врёт).
  const emptyWeeks = weeks.filter((w) => w.emptyBlock || w.days.length === 0).map((w) => w.week);
  if (emptyWeeks.length > 0) {
    notes.push(
      `⚠ Без тренировочного блока: нед ${formatWeekRanges(emptyWeeks)} — выберите цикл для пролёта или сдвиньте старт.`,
    );
  }

  return {
    segments,
    totalPlanWeeks: weeks.length,
    weeks,
    notes,
    emptyWeeks,
    trainingWeeks: weeks.length - emptyWeeks.length,
  };
}

/** Сжать список недель в диапазоны: [2,3,4,7] → «2–4, 7». */
function formatWeekRanges(weeks: number[]): string {
  const sorted = [...weeks].sort((a, b) => a - b);
  const parts: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (const w of sorted.slice(1)) {
    if (w === prev + 1) {
      prev = w;
      continue;
    }
    parts.push(start === prev ? `${start}` : `${start}–${prev}`);
    start = w;
    prev = w;
  }
  if (start != null) parts.push(start === prev ? `${start}` : `${start}–${prev}`);
  return parts.join(', ');
}

/** Обёртка для UI: сгенерировать сезон между стартами с авто/ручным выбором циклов. */
export function buildSeasonWithCompWindow(meets: PLSeasonMeet[], opts: CompGapBuildOptions): CompGapBuildResult {
  return planBetweenCompetitions(meets, opts);
}
