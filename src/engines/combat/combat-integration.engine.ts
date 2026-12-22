/**
 * combat-integration.engine.ts — мосты к дневнику/питанию/кардио (изолировано).
 */

import type { CombatPlan } from './combat.types';
import { cbSessionTagName, combatCue, combatStatus } from './combat-builder.engine';
import { formatCombatWarmup } from './combat-warmup.engine';
import { formatCombatFightSimLine } from './combat-fight-sim.engine';
import { COMBAT_PCT_MAX, COMBAT_PCT_MIN } from './combat-pct';
import type { SparringLoad } from './combat-sparring.engine';
import {
  weightCutNutritionForWeek,
  weightCutFiberForWeek,
  weightCutOrsProtocol,
  combatWeightCutToMealInput,
} from './combat-weight-cut.engine';

export function combatToNutritionPayload(plan: CombatPlan): {
  kcal: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  fiberG: number | null;
  waterMl: number | null;
  sodiumMg: number | null;
  weeklyTrainingKcal?: number | null;
  note: string;
  weighInType?: string;
  orsMmol?: number;
  mealInput?: any;
} {
  const snap: any = plan.inputSnapshot || {};
  const rawBw = Number(snap.bodyweightKg ?? snap.bodyweight);
  const bw = Number.isFinite(rawBw) && rawBw > 30 ? rawBw : null;
  const sex = snap.sex || 'male';
  const wcProtocol = snap.weightCutProtocol || null;
  // Без массы тела КБЖУ не считаем: прежний фолбэк 80 кг — выдуманный атлет,
  // а payload уходит в IndividualPlanContext и применяет macros пользователю.
  if (bw == null) {
    return {
      kcal: null,
      proteinG: null,
      carbsG: null,
      fatG: null,
      fiberG: null,
      waterMl: null,
      sodiumMg: null,
      weeklyTrainingKcal: null,
      note: 'Укажите вес тела в антропометрии — КБЖУ моста не рассчитаны',
    };
  }
  // если есть весогонка — берём точный nutrition из weight-cut (ISSN) для недели 1 (camp) как payload
  if (wcProtocol) {
    const nut = weightCutNutritionForWeek(1, plan.weeks, wcProtocol, bw, sex);
    const meal = combatWeightCutToMealInput(1, plan.weeks, wcProtocol, bw, sex);
    const fiber = weightCutFiberForWeek(1, plan.weeks, wcProtocol);
    const ors = weightCutOrsProtocol(wcProtocol, wcProtocol.targetLossKg);
    return {
      kcal: nut.kcal ?? null,
      proteinG: nut.proteinG ?? null,
      carbsG: nut.carbsG ?? null,
      fatG: (meal as any)?.fat ?? Math.round(bw * (sex === 'female' ? 0.8 : 0.6)),
      fiberG: fiber,
      waterMl: nut.waterMl ?? null,
      sodiumMg: nut.sodiumMg ?? null,
      weighInType: wcProtocol.weighInType || 'day_before_24h',
      orsMmol: ors.orsSodium,
      mealInput: meal,
      note: `Весогонка ${wcProtocol.targetLossKg}кг (${wcProtocol.weighInType === 'same_day_2h' ? 'взвешивание в день' : 'взвешивание за 24ч'}) — W1: ${nut.kcal}ккал P${nut.proteinG}/C${nut.carbsG} волокно ${fiber}г ${nut.notes.join(' | ')}`,
    };
  }
  const weeks = plan.weeksData;
  // `totalSets` недели — уже сумма за неделю. Прежняя формула `avgSets × 38 ×
  // sessionsPerWeek / 3` домножала её на число тренировок (50 сетов/нед и 4 дня
  // давали 2533 ккал вместо 1900): расход зала = сеты/нед × ~38 ккал/сет.
  const avgSets = weeks.reduce((a, w) => a + (w.totalSets || 0), 0) / Math.max(1, weeks.length);
  // Расход силовой части за НЕДЕЛЮ (сеты × ~38 ккал/сет). Это НЕ целевые ккал
  // дня: раньше именно это число уезжало в `kcal`, а читатель
  // (IndividualPlanContext.applyCombatNutrition) пихал его в manualKcal —
  // ДНЕВНУЮ цель — и получал ration на ~800…5000 ккал, который вдобавок
  // противоречил макросам того же объекта (P 2.0 / C 5 / F 0.6 г/кг = 2672 ккал
  // при kcal≈1520). Теперь ккал-цель = Atwater от публикуемых макро-целей
  // (конвенция проекта «kcal из формулы макросов»), а недельный расход вынесен
  // в отдельное честное поле и в note (плюс TDEE — как и была обещана строка).
  const weeklyTrainingKcal = Math.round(avgSets * 38);
  const protein = Math.round(bw * (plan.goal === 'weight_cut' ? 2.3 : 2.0));
  const carbs = Math.round(bw * (plan.goal === 'weight_cut' ? 3 : 5));
  const fat = Math.round(bw * (sex === 'female' ? 0.8 : 0.6));
  const kcal = protein * 4 + carbs * 4 + fat * 9;
  return {
    kcal,
    proteinG: protein,
    carbsG: carbs,
    fatG: fat,
    fiberG: 28,
    waterMl: Math.round(bw * 35),
    sodiumMg: 5000,
    weeklyTrainingKcal,
    note: `Оценка под план ${plan.discipline} avg ${Math.round(avgSets)} сетов/нед · расход зала ~${weeklyTrainingKcal} ккал/нед — прибавь к своему TDEE; дневная цель ${kcal} ккал = P${protein}/C${carbs}/F${fat} (Atwater)`,
  };
}

/** Внешние сессии/нед из входа: явный OutsideLoad, иначе спарринг-декомпозиция
 *  (hard+tech+wrest, кламп 0..4 как в sparringWeeklyLoad). Нет данных — 0, не 5. */
function outsideSessionsPerWeek(plan: CombatPlan): number {
  const snap: any = plan.inputSnapshot || {};
  const outside = Number(snap.outsideLoad?.sessionsPerWeek);
  if (Number.isFinite(outside) && outside > 0) return outside;
  const sparring = snap.sparringLoad as SparringLoad | null | undefined;
  if (!sparring) return 0;
  const clamp = (v: unknown) => Math.max(0, Math.min(4, Math.round(Number(v) || 0)));
  return clamp(sparring.hardSparSessions) + clamp(sparring.techSparSessions) + clamp(sparring.wrestlingSessions);
}

export function combatToCardioPayload(plan: CombatPlan): {
  zone2MinPerWeek: number;
  hiitSessions: number;
  totalConditioningMin: number;
  outsideLoad: number | null;
  needsAerobicMaintenance: boolean;
} | null {
  const cond = (plan as any).conditioning as { sessions: any[][] } | null | undefined;
  const snapOutside = (plan.inputSnapshot as any)?.outsideLoad;
  const snapLoad =
    typeof snapOutside === 'number'
      ? snapOutside
      : snapOutside && typeof snapOutside === 'object'
        ? Math.round(
            (snapOutside.sessionsPerWeek || 0) * (snapOutside.avgDurationMin || 0) * (snapOutside.avgSRPE || 0),
          )
        : null;
  const outsideLoad = (plan as any).outsideMetrics?.weeklyLoad ?? snapLoad ?? null;
  if (!cond) {
    // даже без кондиции — даём maintenance Zone2 если высокая внезальная (P0-2)
    const outsideSessions = outsideSessionsPerWeek(plan);
    if (outsideSessions >= 5)
      return {
        zone2MinPerWeek: 30,
        hiitSessions: 0,
        totalConditioningMin: 30,
        outsideLoad,
        needsAerobicMaintenance: true,
      };
    return null;
  }
  let zone2 = 0;
  let hiit = 0;
  let total = 0;
  for (const week of cond.sessions)
    for (const s of week as any[]) {
      if ((s as any).modality === 'aerobic') zone2 += (s as any).durationMin || 0;
      if ((s as any).modality === 'alactic' || (s as any).modality === 'lactic') hiit += 1;
      total += (s as any).durationMin || 0;
    }
  const weeks = (plan as any).weeks || 1;
  const outsideSessions = outsideSessionsPerWeek(plan);
  return {
    zone2MinPerWeek: Math.round(zone2 / weeks),
    hiitSessions: Math.round(hiit / weeks),
    totalConditioningMin: Math.round(total / weeks),
    outsideLoad,
    needsAerobicMaintenance: outsideSessions >= 5,
  };
}

// ── P2: типизированные исходящие (тот же канал localStorage + he-combat-updated,
// потребители: IndividualPlanContext слушает he-combat-updated, CardioConstructor читает payload) ──
/** Питание → IndividualPlanContext (слушатель `he-combat-updated`, ключ `he_combat_nutrition_payload`). */
export type CombatNutritionPayload = ReturnType<typeof combatToNutritionPayload> & {
  planId: string;
  bodyweight: number;
  discipline: string;
  goal: string;
};
/** Кардио → CardioConstructor (читает `he_combat_cardio_payload`, кнопка «Применить Zone2»). */
export type CombatCardioPayload = NonNullable<ReturnType<typeof combatToCardioPayload>> & {
  planId: string;
};

/* ── P0-5: экспорт плана единоборств в ручную библиотеку ─────────────────────
 * Раньше UI собирал объект с direction:'combat' без daysPerWeek/weeks и без
 * тела — saveUserProgram молча отбрасывал его (ложный тост «Экспортировано»).
 * Теперь — полноценный UserProgram с CombatProgramBody (та же недельная форма,
 * что BB/arm: session.blocks[].sets). Чистая функция — тестируемая. */

type UserPhase = 'accumulation' | 'intensification' | 'deload' | 'peaking';

function combatPhaseToUserPhase(p: string): UserPhase {
  if (p === 'deload') return 'deload';
  if (p === 'realization' || p === 'taper') return 'peaking';
  if (p === 'transmutation' || p === 'power' || p === 'conjugate') return 'intensification';
  return 'accumulation';
}

/**
 * G14: формат боя по неделям из уже посчитанных кондиционных сессий.
 * Строка — канон `formatCombatFightSimLine`; разные форматы недели склеиваются « · ».
 * Пустая мапа не пишется в combatMeta: старые планы остаются байт-в-байт.
 */
/** G14: дни недели (0=Пн), к которым относится fightSim-строка (suggestedDays). */
function combatFightSimDaysByWeek(plan: CombatPlan): Record<number, number[]> {
  const out: Record<number, number[]> = {};
  const conditioning = (plan as any).conditioning as { sessions?: any[][] } | null | undefined;
  const sessions = Array.isArray(conditioning?.sessions) ? (conditioning!.sessions as any[][]) : [];
  sessions.forEach((week, index) => {
    const days = new Set<number>();
    for (const session of week || []) {
      if (!session?.fightSim) continue;
      for (const d of session.suggestedDays || []) if (Number.isInteger(d) && d >= 0 && d <= 6) days.add(d);
    }
    if (days.size > 0) out[index + 1] = [...days].sort((a, b) => a - b);
  });
  return out;
}

function combatFightSimByWeek(plan: CombatPlan): Record<number, string> {
  const byWeek: Record<number, string> = {};
  const conditioning = (plan as any).conditioning as { sessions?: any[][] } | null | undefined;
  const sessions = Array.isArray(conditioning?.sessions) ? (conditioning!.sessions as any[][]) : [];
  sessions.forEach((week, index) => {
    const lines: string[] = [];
    for (const session of week || []) {
      const line = formatCombatFightSimLine(session?.fightSim);
      if (line && !lines.includes(line)) lines.push(line);
    }
    if (lines.length > 0) byWeek[index + 1] = lines.join(' · ');
  });
  return byWeek;
}

/**
 * G1: идентичность программы для запуска/экспорта. Опции нужны, когда план
 * показан как сохранённый A/B-вариант: программа должна лечь в библиотеку под
 * id варианта, а сам план (`plan.id`, id сессий/блоков) не мутируется.
 * Пустые opts — прежнее поведение (id/title из плана).
 */
export interface CombatProgramIdentityOptions {
  id?: string;
  title?: string;
}

export function combatPlanToUserProgram(plan: CombatPlan, opts: CombatProgramIdentityOptions = {}): any {
  const snap: any = plan.inputSnapshot || {};
  // G14: строка формата боя по неделям — метаданные программы, а не UI-состояние.
  const fightSimByWeek = combatFightSimByWeek(plan);
  const fightSimDaysByWeek = combatFightSimDaysByWeek(plan);
  const variantTitle = typeof opts.title === 'string' ? opts.title.trim() : '';
  const programId = typeof opts.id === 'string' && opts.id.trim() ? opts.id.trim() : plan.id;
  const programTitle = variantTitle
    ? `Единоборства ${plan.discipline} · ${variantTitle}`
    : `Единоборства ${plan.discipline} ${plan.weeks}нед`;
  const weeks = (plan.weeksData || []).map((w) => ({
    week: w.week,
    phase: combatPhaseToUserPhase(w.phase),
    deload: !!w.deload,
    sessions: (w.sessions || []).map((s) => {
      const tag = String(s.sessionTag || '');
      // G5: разминка сессии — готовая строка для UserSession.warmup (поле уже
      // существует в типе ручной программы), без отдельных блоков/сетов.
      const warm = formatCombatWarmup(s.warmup);
      return {
        id: `cbs_${plan.id}_${w.week}_${s.day}`,
        // Имя — человекочитаемое (cbSessionTagName: upper_power → «Верх · тяж»),
        // сырой тег остаётся в focus: по нему матчатся дни и редактор.
        name: tag ? cbSessionTagName(tag) : `День ${s.day}`,
        focus: tag,
        character: s.character || null,
        estimatedMin: s.durationMin,
        ...(warm ? { warmup: warm.text } : {}),
        // День недели (0=Пн…6=Вс) из 1-based `day` сессии: без него календарь
        // ставил дни подряд от startDate и терял расписание программы.
        dayOfWeek: Math.max(0, Math.min(6, (s.day || 1) - 1)),
        blocks: (s.exercises || []).map((e, ei) => {
          const sets = (e.workSets || []).map((st) => {
            // G2: pct из плана дублирует кг (weight остаётся). Store валидирует
            // pctOf1RM в 0.3..1.1 — вне границ процент не публикуем, а не ломаем
            // программу; сет всё равно несёт кг.
            const pct = typeof st.pct === 'number' && Number.isFinite(st.pct) ? Math.round(st.pct) : null;
            const pctValid = pct != null && pct >= COMBAT_PCT_MIN && pct <= COMBAT_PCT_MAX;
            // G15: целевая скорость — только осмысленный диапазон VBT (0 < v ≤ 5),
            // иначе undefined: выдуманный ориентир хуже его отсутствия.
            const rawVelocity = Number(st.targetVelocity);
            const targetVelocity =
              Number.isFinite(rawVelocity) && rawVelocity > 0 && rawVelocity <= 5
                ? Math.round(rawVelocity * 100) / 100
                : undefined;
            return {
              reps: st.reps,
              rir: st.rir,
              weight: st.weight,
              ...(st.tempo ? { tempo: st.tempo } : {}),
              ...(st.restSeconds != null ? { restSec: st.restSeconds } : {}),
              ...((st.holdSeconds ?? (e as any).holdSeconds) != null
                ? { holdSeconds: st.holdSeconds ?? (e as any).holdSeconds }
                : {}),
              ...(pctValid ? { pctOf1RM: (pct as number) / 100, weightMode: 'pct' as const } : {}),
              ...(targetVelocity != null ? { velocityMs: targetVelocity } : {}),
            };
          });
          // План сам знает, где вес 0 — это своё тело: regex по имени не ловил
          // deadbug/лодочку/изометрии шеи, и плеер не давал завершить сессию.
          const bodyweight = sets.length > 0 && sets.every((st) => Number(st.weight) <= 0);
          const warmupSets = (e.warmupSets || []).map((wu) => ({ load: wu.weight, reps: wu.reps }));
          // G6: техника и статус — в одной заметке, но из разных полей (не теряем ни то, ни другое).
          const cue = combatCue(e);
          const status = combatStatus(e);
          return {
            id: `cbb_${plan.id}_${w.week}_${s.day}_${ei}`,
            type: e.role === 'primary' ? 'compound' : 'accessory',
            exerciseName: e.name,
            muscle: e.group,
            role: e.role,
            character: e.character,
            // G6: техника — отдельным полем (`UserBlock.technique` → runtime `technique`),
            // note остаётся «cue · status» для прежних потребителей.
            ...(cue ? { technique: cue } : {}),
            note: [cue, status].filter(Boolean).join(' · ') || undefined,
            sets,
            ...(bodyweight ? { isBodyweight: true } : {}),
            ...(warmupSets.length > 0 ? { warmupSets } : {}),
          };
        }),
      };
    }),
  }));
  const firstWeek = plan.weeksData?.[0];
  const daysPerWeek = Math.max(1, Math.min(7, firstWeek?.sessions?.length || snap.daysPerWeek || 3));
  const microcycleTemplate = {
    daySlots: (firstWeek?.sessions || []).map((s, i) => ({
      day: i + 1,
      label: s.sessionTag || `День ${i + 1}`,
      muscles: [],
    })),
  };
  const now = new Date().toISOString();
  return {
    meta: {
      id: programId,
      title: programTitle,
      author: 'BioStack',
      goal: plan.goal,
      level: plan.level,
      daysPerWeek,
      weeks: plan.weeksData.length,
      direction: 'combat',
      createdAt: now,
      updatedAt: now,
      source: 'from_build',
      // C-P2-4: provenance плана (готовая программа/данные) — аддитивно, не ломая
      // ProgramSource у ручной программы (UI/хранилище ожидают строку).
      combatSource: plan.source ?? null,
      tags: ['combat', plan.discipline],
      notes: (plan.rationale || []).slice(0, 3).join(' · '),
    },
    combat: {
      direction: 'combat',
      microcycleTemplate,
      weeks,
      volumeBudget: {},
      progression: { loadStrategy: 'double_progression', deloadProtocol: 'pump', intensityTechniques: ['none'] },
      constraints: { equipment: snap.equipment || [] },
      combatMeta: {
        discipline: plan.discipline,
        goal: plan.goal,
        fightStyle: snap.fightStyle,
        patternId: plan.patternId,
        weeks: plan.weeks,
        lowImpactMode: snap.lowImpactMode === true,
        impactLoad: plan.impactLoad ?? null,
        // G14: строка формата боя по неделям — переживает перепубликацию в runtime.
        ...(Object.keys(fightSimByWeek).length > 0 ? { fightSimByWeek } : {}),
        ...(Object.keys(fightSimDaysByWeek).length > 0 ? { fightSimDaysByWeek } : {}),
      },
    },
  };
}
